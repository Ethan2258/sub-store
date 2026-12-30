import service from "@/api";
import { useEnvApi } from "@/api/env";
import i18n from "@/locales";
import { useAppNotifyStore } from "@/store/appNotify";
import { useArtifactsStore } from "@/store/artifacts";
import { useGlobalStore } from "@/store/global";
import { useSettingsStore } from "@/store/settings";
import { useSubsStore } from "@/store/subs";
import { installFlowCache } from "@/utils/flowCache";
import { attachRequestScope, runInRequestScope } from "@/utils/requestScope";

let activeInitialization: AbortController | undefined;
let activeBackend: string | undefined;

export const initStores = async (
  needNotify: boolean,
  needFetchFlow: boolean,
  needRefreshCache: boolean
) => {
  activeInitialization?.abort();
  const controller = new AbortController();
  const { signal } = controller;
  activeInitialization = controller;
  const isCurrent = () => activeInitialization === controller && !signal.aborted;

  const { showNotify } = useAppNotifyStore();
  const globalStore = useGlobalStore();
  const subsStore = useSubsStore();
  const artifactsStore = useArtifactsStore();
  const settingsStore = useSettingsStore();
  attachRequestScope(service);
  if (activeBackend !== undefined && activeBackend !== globalStore.ishostApi) {
    // Don't retain a previous backend's lists or settings if a request
    // fails. Identical URLs must also be fetched again by missingOnly.
    subsStore.cancelFetchFlows();
    subsStore.$reset();
    artifactsStore.$reset();
    settingsStore.$reset();
  }
  activeBackend = globalStore.ishostApi;
  installFlowCache(subsStore, activeBackend);

  const { t } = i18n.global;
  let isSucceed = true;
  let flowsPromise: Promise<void> | undefined;
  const fetchFlows = () => {
    signal.addEventListener("abort", () => subsStore.cancelFetchFlows(), { once: true });
    return subsStore.fetchFlows();
  };
  if (needRefreshCache) {
    showNotify({ title: t("globalNotify.refresh.loading"), type: "primary" });
  }
  globalStore.setLoading(true);
  globalStore.setFetchResult(true);

  try {
    try {
      localStorage.removeItem("envCache");

      // Lists don't depend on the env check; start them together so the
      // page waits for one round trip instead of several in a row.
      const lists = runInRequestScope(signal, () => subsStore.startListRequests());

      const configuredTimeout = Number(localStorage.getItem("timeout"));
      const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0
        ? configuredTimeout
        : 3000;
      const envController = new AbortController();
      const abortEnvRequest = () => envController.abort();
      signal.addEventListener("abort", abortEnvRequest, { once: true });
      let timeoutId: ReturnType<typeof setTimeout> | undefined;

      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            envController.abort();
            reject(new Error("Backend connection timeout"));
          }, timeoutMs);
        });
        await Promise.race([
          runInRequestScope(envController.signal, () => globalStore.setEnv()),
          timeoutPromise,
        ]);
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
        signal.removeEventListener("abort", abortEnvRequest);
      }

      if (!isCurrent()) return;
      const hasBackendEnv = Object.keys(globalStore.env).length > 0 && globalStore.env.backend;
      if (!hasBackendEnv) {
        globalStore.setFetchResult(false);
        isSucceed = false;
        throw new Error("Failed to get backend environment info");
      }

      // A manual refresh invalidates cached response headers on the backend.
      // Run it alongside the lists, but never query traffic before it finishes.
      const cacheReady = needRefreshCache
        ? runInRequestScope(signal, () => useEnvApi().refreshCache()).then(({ data }) => {
            if (isCurrent() && data?.status !== "success") {
              globalStore.setFetchResult(false);
              isSucceed = false;
            }
          })
        : Promise.resolve();

      // Queue settings and sync configs as soon as the backend is known.
      // They mustn't sit behind a slow traffic query for every subscription.
      await runInRequestScope(signal, () => Promise.all([
        settingsStore.fetchSettings(),
        artifactsStore.fetchArtifactsData(),
        lists.all,
        Promise.all([lists.subscriptions, cacheReady]).then(([loaded]) => {
          if (!loaded || !isCurrent() || !needFetchFlow) return;
          flowsPromise = fetchFlows().catch((error) => {
            if (!signal.aborted) console.error("Error fetching flows:", error);
          });
        }),
      ]));
      if (!isCurrent()) return;
      await runInRequestScope(signal, () => settingsStore.syncLocalAppearanceSetting());
      if (!isCurrent()) return;
    } catch (error) {
      if (!isCurrent()) return;
      // Prevent late list responses from repopulating the failed session.
      controller.abort();
      console.error("Error initializing stores:", error);
      globalStore.setFetchResult(false);
      subsStore.subs = [];
      subsStore.collections = [];
      return;
    }

    if (!isCurrent()) return;
    if (isSucceed && needNotify) {
      showNotify({ title: t("globalNotify.refresh.succeed"), type: "primary" });
    }
    globalStore.setLoading(false);

    await flowsPromise;
  } finally {
    if (activeInitialization === controller) {
      globalStore.setLoading(false);
      activeInitialization = undefined;
    }
  }
};
