import { useSubsApi } from '@/api/subs';
import { useFilesApi } from '@/api/files';
import { useShareApi } from '@/api/share';
import i18n from '@/locales';
import { useAppNotifyStore } from '@/store/appNotify';
import { cacheFlow } from '@/utils/flowCache';
import { getFlowsUrlList, type FlowUrlItem } from '@/utils/getFlowsUrlList';
import { createFlowPicker } from '@/utils/flowPriority';
import { getConfiguredConcurrency, getFrontendRequestConcurrency, isAbortError, runFrontendRequestTask } from '@/utils/requestConcurrency';
import { isShareExpirationMode, isShareExpirationUnit } from '@/utils/share';
import { normalizeItemTags, normalizeTagArray } from '@/utils/shareTags';
import { defineStore } from 'pinia';

const { t } = i18n.global;
const subsApi = useSubsApi();
const filesApi = useFilesApi();
const shareApi = useShareApi();

// Reserve each key before starting the workers. A targeted refresh can then
// supersede a background request even if it hasn't reached the queue yet.
type FlowRequest = { item: FlowUrlItem; controller?: AbortController };
const latestFlowRequests = new Map<string, FlowRequest>();

// Pinia caches the getter until a list or a name changes. Keep the same first
// match as Array.find when resolving references from collections and files.
const indexByName = <T extends { name: string }>(items: T[]) => {
  const index = new Map<string, T>();
  for (const item of items) {
    if (!index.has(item.name)) index.set(item.name, item);
  }
  return (name: string) => index.get(name);
};

type FetchFlowsOptions = {
  cancelPrevious?: boolean;
  missingOnly?: boolean;
  priority?: number;
};

const normalizeShare = (share: Share): Share => {
  const expiresAt = share?.expiresAt == null ? null : Number(share.expiresAt);
  const exp = share?.exp == null ? null : Number(share.exp);
  const count = share?.count == null ? null : Number(share.count);
  const usedCount = share?.usedCount == null ? null : Number(share.usedCount);
  const mode = isShareExpirationMode(share?.mode) ? share.mode : null;
  const expiresValue = share?.expiresValue == null ? null : Number(share.expiresValue);
  const expiresUnit = isShareExpirationUnit(share?.expiresUnit) ? share.expiresUnit : null;

  return {
    ...share,
    tag: normalizeTagArray(share?.tag),
    mode,
    expiresValue: Number.isFinite(expiresValue) && expiresValue > 0 ? String(expiresValue) : null,
    expiresUnit,
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : null,
    exp: Number.isFinite(exp) ? exp : null,
    count: Number.isSafeInteger(count) ? count : null,
    usedCount: Number.isSafeInteger(usedCount) ? usedCount : null,
  };
};

type ShareUpdateResult =
  | {
      status: 'success';
      token: string | null;
    }
  | {
      status: 'retry_create';
    }
  | {
      status: 'failed';
    };
// class TaskProcessor {
//   #fulfilledIndexes; // 已完成任务的索引集合
//   #results; // 所有任务的执行结果
//   #shouldStopAll; //停止所有任务
//   #stopCount; //已停止任务的数量

//   /**
//    * 状态初始化函数
//    * @private
//    */

//   #initializeState() {
//     this.#fulfilledIndexes = new Set();
//     this.#results = [];
//     this.#shouldStopAll = false;
//     this.#stopCount = 0;
//   }

//   /**
//    * 停止所有任务
//    * @param {string} [message]
//    */
//   stopAll(message = "") {
//     this.#shouldStopAll = true;
//     throw new Error(message);
//   }

//   /**
//    * 停止单个任务
//    * @param {string} [message]
//    */
//   stop(message = "") {
//     this.#stopCount++;
//     throw new Error(message);
//   }

//   /**
//    * 创建延时Promise
//    * @param {number} seconds - 延时秒数
//    * @returns {Promise<void>}
//    */
//   #delay(seconds) {
//     return seconds
//       ? new Promise((resolve) => setTimeout(resolve, seconds * 1000))
//       : Promise.resolve();
//   }

//   /**
//    * 检查值是否为Promise
//    * @param {any} value
//    * @returns {boolean}
//    */
//   #isPromise(value) {
//     return Boolean(value && typeof value.then === "function");
//   }

//   /**
//    * 任务标准化
//    * @param {Function|Promise|any} task
//    * @returns {Function}
//    */
//   #normalizeTask(task) {
//     if (this.#isPromise(task)) return task;
//     if (typeof task === "function") return task;
//     return () => task;
//   }

//   /**
//    * 处理Promise数组，分类收集成功和失败结果
//    * @param {Array<Promise>} promiseArray - Promise数组
//    * @returns {Promise<{resolve?: Array, reject?: Array}>}
//    */
//   async #resolvePromises(promiseArray) {
//     const reject = [];
//     const resolve = [];

//     for (const promise of promiseArray) {
//       try {
//         resolve.push(await promise);
//       } catch (error) {
//         reject.push(error);
//       }
//     }

//     if (resolve.length && !reject.length) return { resolve };
//     if (reject.length && !resolve.length) return { reject };
//     return { resolve, reject };
//   }

//   /**
//    * 执行限制并发数的任务组
//    * @param {Array} tasks - 任务数组
//    * @param {number} concurrencyLimit - 并发限制
//    * @returns {Promise<boolean>} 是否所有任务都已完成
//    */
//   async #executeTasksWithLimit(tasks, concurrencyLimit) {
//     const executing = new Set();

//     for (let i = 0; i < tasks.length; i++) {
//       // 检查是否需要中断所有任务处理
//       if (this.#shouldStopAll) return false;
//       // 如果该任务已完成，继续下一个任务
//       if (this.#fulfilledIndexes.has(i)) continue;

//       const task = tasks[i];
//       const p = this.#isPromise(task) ? task : Promise.resolve().then(task);
//       this.#results[i] = p;

//       const e = p.then(() => {
//         executing.delete(e);
//         this.#fulfilledIndexes.add(i);
//       });

//       executing.add(e);

//       console.log('并发数', executing.size)

//       executing.size >= concurrencyLimit &&
//         (await Promise.race(executing).catch(() => {}));
//     }

//     await Promise.allSettled(this.#results);
//     return this.#fulfilledIndexes.size + this.#stopCount >= tasks.length;
//   }

//   /**
//    * 处理并发任务的主函数
//    * @param {Array} tasks - 任务数组
//    * @param {number} [concurrencyLimit=10] - 并发限制
//    * @param {number} [maxRetry=2] - 最大重试次数
//    * @param {number} [waitTime=0] - 重试等待时间(秒)
//    * @returns {Promise<{resolve?: Array, reject?: Array}>}
//    */
//   async runTasks({ tasks = [], concurrencyLimit = 10, maxRetry = 2, waitTime = 0 }) {
//     this.#initializeState();
//     tasks = tasks.map(this.#normalizeTask, this);

//     while (maxRetry-- && !this.#shouldStopAll) {
//       const isFulfilled = await this.#executeTasksWithLimit(tasks, concurrencyLimit);
//       if (isFulfilled) break;
//       maxRetry && (await this.#delay(waitTime));
//     }

//     return this.#resolvePromises(this.#results);
//   }
// }
export const useSubsStore = defineStore('subsStore', {
  state: (): SubsStoreState => {
    return {
      subs: [],
      collections: [],
      flows: {},
      files: [],
      shares: [],
    };
  },
  getters: {
    hasSubs: ({ subs }): boolean => subs.length > 0,
    hasCollections: ({ collections }): boolean => collections.length > 0,
    getOneSub: ({ subs }): GetOne<Sub> => indexByName(subs),
    getOneCollection: ({ collections }): GetOne<Collection> => indexByName(collections),
    hasFiles: ({ files }): boolean => files.length > 0,
    getOneFile: ({ files }): GetOne<any> => indexByName(files),
    hasShares: ({ shares }): boolean => shares.length > 0,
    getOneShare:
      ({ shares }): GetOne<Share> =>
      (token: string) =>
        shares.find(share => share.token === token),
  },
  actions: {
    // Startup can begin loading traffic while larger file lists are still in flight.
    // Other callers still await all four lists via fetchSubsData.
    startListRequests() {
      const subscriptions = runFrontendRequestTask(async () => {
        const res = await subsApi.getSubs();
        if (res?.data?.status !== 'success' || !Array.isArray(res.data.data)) return false;
        this.subs = res.data.data.map(normalizeItemTags);
        return true;
      }, 'subs.getSubs').catch(() => false);
      const all = Promise.allSettled([
        subscriptions,
        runFrontendRequestTask(async () => {
          const res = await subsApi.getCollections();
          if (res?.data?.status !== 'success' || !Array.isArray(res.data.data)) return false;
          this.collections = res.data.data.map(normalizeItemTags);
          return true;
        }, 'subs.getCollections'),
        runFrontendRequestTask(async () => {
          const res = await filesApi.getWholeFiles();
          if (res?.data?.status !== 'success' || !Array.isArray(res.data.data)) return false;
          this.files = res.data.data.map(normalizeItemTags);
          return true;
        }, 'files.getWholeFiles'),
        runFrontendRequestTask(async () => {
          const res = await shareApi.getShares();
          if (res?.data?.status !== 'success' || !Array.isArray(res.data.data)) return false;
          this.shares = res.data.data.map(normalizeShare);
          return true;
        }, 'share.getShares'),
      ]).then(results => results.every(result => result.status === 'fulfilled' && result.value));
      return { subscriptions, all };
    },
    fetchSubsData() {
      return this.startListRequests().all;
    },
    setOneData(type: string, name: string, data: any) {
      const index = this[type].findIndex(item => item.name === name);
      if (index !== -1) {
        this[type][index] = data;
      }
    },
    async updateOneData(type: string, name: string) {
      try {
        let res;
        if (type === 'subs') {
          res = await subsApi.getOne('sub', name);
        } else if (type === 'collections') {
          res = await subsApi.getOne('collection', name);
        } else if (type === 'files') {
          res = await filesApi.getWholeFile(name);
        }
        if (res?.data?.status === 'success') {
          this.setOneData(type, name, normalizeItemTags(res.data.data));
        } 
      } catch (error) {
        console.log('updateOneData error', error);
      }
    },
    cancelFetchFlows() {
      for (const request of latestFlowRequests.values()) request.controller?.abort();
      latestFlowRequests.clear();
    },
    async fetchFlows(sub?: Sub[], options: FetchFlowsOptions = {}) {
      if (window.location.pathname !== '/subs') {
        this.cancelFetchFlows();
        return;
      }

      const {
        missingOnly = false,
        cancelPrevious = !sub && !missingOnly,
        priority = sub ? 100 : -1,
      } = options;
      if (cancelPrevious) this.cancelFetchFlows();

      const requests = new Map<string, FlowRequest>();
      for (const item of getFlowsUrlList(sub || this.subs)) {
        const [url, name, noFlow] = item;
        const previous = latestFlowRequests.get(url);
        if (missingOnly && (previous || (this.flows[url] && !(this.flows[url] as any).cached))) continue;
        previous?.controller?.abort();
        if (noFlow) {
          latestFlowRequests.delete(url);
          this.flows[url] = { status: 'noFlow' };
          cacheFlow(name);
          continue;
        }
        const request = { item };
        latestFlowRequests.set(url, request);
        requests.set(url, request);
      }

      // Keep at most one task per slot in the shared queue. Thousands of
      // subscriptions shouldn't need thousands of promises, abort controllers
      // and listeners, or a scan of the entire backlog when a slot opens.
      const next = createFlowPicker(requests);
      const count = Math.min(requests.size, getFrontendRequestConcurrency());
      const automatic = getConfiguredConcurrency() === undefined;
      let workers = count;
      const worker = async () => {
        while (requests.size) {
          const request = next();
          if (!request) return;
          const [url, name, , hideExpire, showRemaining] = request.item;
          if (latestFlowRequests.get(url) !== request) continue;
          request.controller = new AbortController();
          const { signal } = request.controller;
          try {
            const res = await runFrontendRequestTask(
              () => subsApi.getFlow(name, signal),
              'subs.getFlow',
              { priority, signal },
            );
            if (signal.aborted || latestFlowRequests.get(url) !== request) continue;
            const data = res?.data;
            if (data?.status === 'success' || (data?.status === 'failed' && data.error)) {
              this.flows[url] = { ...data, hideExpire, showRemaining };
              cacheFlow(name, data);
            }
            // Retire extra workers for this batch if the service is overloaded.
            if (automatic && workers > 3 && (res?.status === 429 || res?.status === 503)) {
              workers--;
              return;
            }
          } catch (error) {
            if (!signal.aborted && !isAbortError(error)) console.error('Error fetching flow', error);
          } finally {
            if (latestFlowRequests.get(url) === request) {
              latestFlowRequests.delete(url);
              // Network failures can resolve without a response. A present
              // but empty key ends the loading state and allows a later retry.
              if (!signal.aborted && !(url in this.flows)) this.flows[url] = null;
            }
          }
        }
      };
      await Promise.all(Array.from({ length: count }, worker));
    },
    async deleteSub(
      type: SubsType,
      name: string,
      mode?: DeleteMode,
      isShowNotify: boolean = true,
    ) {
      try {
        const { showNotify } = useAppNotifyStore();

        const { data } = await subsApi.deleteSub(type, name, mode);
        if (data.status === 'success') {
          await this.fetchSubsData();
          isShowNotify && showNotify({
            type: mode === 'archive' ? 'success' : 'danger',
            title:
              mode === 'archive'
                ? t('archivePage.liveDelete.succeedNotify')
                : t('subPage.deleteSub.succeedNotify'),
          });
          return true;
        }
      } catch (error) {
        console.log('deleteSub error', error);
      }

      return false;
    },
    async fetchFiles() {
      await runFrontendRequestTask(() => filesApi.getWholeFiles(), 'files.getWholeFiles').then(res => {
        if ('data' in res.data) {
          this.files = res.data.data;
        }
      }).catch((err) => {
        console.log('fetchFiles err', err);
      });
    },
    async deleteFile(
      name: string,
      mode?: DeleteMode,
      isShowNotify: boolean = true,
    ) {
      try {
        const { showNotify } = useAppNotifyStore();

        const { data } = await filesApi.deleteFile(name, mode);
        if (data.status === 'success') {
          await this.fetchFiles();
          isShowNotify && showNotify({
            type: mode === 'archive' ? 'success' : 'danger',
            title:
              mode === 'archive'
                ? t('archivePage.liveDelete.succeedNotify')
                : t('filePage.deleteFile.succeedNotify'),
          });
          return true;
        }
      } catch (error) {
        console.log('deleteFile error', error);
      }

      return false;
    },
    async fetchShareData() {
      await runFrontendRequestTask(() => shareApi.getShares(), 'share.getShares').then((res) => {
        if ("data" in res.data) {
          this.shares = res.data.data.map(normalizeShare);
        }
      }).catch((err) => {
        console.log('fetchShareData err', err);
      });
    },
    async deleteShare(
      token: string,
      type: string,
      name: string,
      mode?: DeleteMode,
      isShowNotify: boolean = true,
    ) {
      try {
        const { showNotify } = useAppNotifyStore();

        const { data } = await shareApi.deleteShare(token, type, name, mode);
        if (data.status === "success") {
          await this.fetchShareData();
          isShowNotify && showNotify({
            type: mode === 'archive' ? 'success' : "danger",
            title:
              mode === 'archive'
                ? t('archivePage.liveDelete.succeedNotify')
                : t("sharePage.deleteShare.succeedNotify"),
          });
          return true;
        }
      } catch (error) {
        console.log('deleteShare error', error);
      }

      return false;
    },
    async updateShare(
      token: string,
      type: string,
      name: string,
      data: ShareToken,
      isShowNotify: boolean = true,
    ): Promise<ShareUpdateResult> {
      let deleteSucceeded = false;
      try {
        const { showNotify } = useAppNotifyStore();

        const deleteRes = await shareApi.deleteShare(token, type, name);
        if (deleteRes.data.status !== 'success') {
          throw new Error('deleteShare failed');
        }
        deleteSucceeded = true;

        const createRes = await shareApi.createShare(data);
        if (createRes.data.status === 'success') {
          await this.fetchShareData();
          isShowNotify && showNotify({
            type: 'success',
            title: t('sharePage.editor.edit.succeedNotify'),
          });
          return {
            status: 'success',
            token: createRes.data.data?.token || null,
          };
        }

        return {
          status: 'retry_create',
        };
      } catch (error) {
        console.log('updateShare error', error);
      }

      if (isShowNotify) {
        const { showNotify } = useAppNotifyStore();
        showNotify({
          type: 'danger',
          title: t('sharePage.editor.failNotify'),
        });
      }

      return {
        status: deleteSucceeded ? 'retry_create' : 'failed',
      };
    },
  },
});
