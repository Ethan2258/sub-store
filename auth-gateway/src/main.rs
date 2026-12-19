// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

mod config;
mod crypto;
mod pages;
mod server;
mod state;
mod webauthn;

use std::io::{self, BufRead};
use std::net::SocketAddr;
use std::process;
use std::sync::Arc;
use std::time::Duration;

use tokio::net::TcpListener;

use crate::config::Config;
use crate::crypto::generate_env_credentials;
use crate::server::build_router;
use crate::state::AppState;

fn run_gen_env(arg_password: Option<String>) -> Result<(), String> {
    let password = match arg_password {
        Some(pw) => pw,
        None => {
            let mut line = String::new();
            io::stdin()
                .lock()
                .read_line(&mut line)
                .map_err(|e| format!("Failed to read password from stdin: {e}"))?;
            line.trim_end_matches(&['\r', '\n'][..]).to_string()
        }
    };
    let (salt, hash, secret) = generate_env_credentials(&password)?;
    println!("PASSWORD_SALT={salt}");
    println!("PASSWORD_HASH={hash}");
    println!("SESSION_SECRET={secret}");
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            sig.recv().await;
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}

#[tokio::main]
async fn main() {
    let mut args = std::env::args().skip(1);
    if let Some(cmd) = args.next() {
        match cmd.as_str() {
            "gen-env" => {
                if let Err(err) = run_gen_env(args.next()) {
                    eprintln!("Error: {err}");
                    process::exit(1);
                }
                return;
            }
            "--version" | "-V" => {
                println!("{} {}", env!("CARGO_PKG_NAME"), env!("CARGO_PKG_VERSION"));
                return;
            }
            other => {
                eprintln!("Unknown argument: {other}");
                eprintln!("Usage: substore-auth [gen-env [password] | --version]");
                process::exit(2);
            }
        }
    }

    let config = match Config::from_env() {
        Ok(c) => c,
        Err(err) => {
            eprintln!("Configuration error: {err}");
            process::exit(1);
        }
    };

    let bind_addr = format!("{}:{}", config.host, config.port);
    let state = match AppState::new(config) {
        Ok(s) => Arc::new(s),
        Err(err) => {
            eprintln!("State error: {err}");
            process::exit(1);
        }
    };

    let cleanup_state = state.clone();
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(60));
        interval.tick().await;
        loop {
            interval.tick().await;
            cleanup_state.cleanup_expired();
        }
    });

    let listener = match TcpListener::bind(&bind_addr).await {
        Ok(l) => l,
        Err(err) => {
            eprintln!("Failed to bind {bind_addr}: {err}");
            process::exit(1);
        }
    };

    println!("Sub-Store auth listening on {bind_addr}");

    let app = build_router(state);
    if let Err(err) = axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await
    {
        eprintln!("Server error: {err}");
        process::exit(1);
    }
}
