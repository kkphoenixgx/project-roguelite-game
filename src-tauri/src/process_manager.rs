use std::sync::Mutex;
use tauri_plugin_shell::process::CommandChild;
use log::info;

static REGISTERED_CHILDREN: Mutex<Vec<(String, CommandChild)>> = Mutex::new(Vec::new());

/// Registra um processo filho (sidecar) para gerenciamento de ciclo de vida e encerramento gracioso.
pub fn register_child(name: &str, child: CommandChild) {
    if let Ok(mut list) = REGISTERED_CHILDREN.lock() {
        info!("[ProcessManager] Registrado processo filho: {} (PID: {})", name, child.pid());
        list.push((name.to_string(), child));
    }
}

/// Encerra todos os processos filhos registrados imediatamente sem bloquear a thread principal.
pub fn kill_all_children() {
    let mut pids_and_names = Vec::new();
    if let Ok(mut list) = REGISTERED_CHILDREN.lock() {
        while let Some((name, child)) = list.pop() {
            let pid = child.pid();
            info!("[ProcessManager] Encerrando processo filho: {} (PID: {})", name, pid);
            let _ = child.kill();
            pids_and_names.push((name, pid));
        }
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        for (_name, pid) in pids_and_names {
            // No Windows, encerra a árvore completa de subprocessos gerados pelo sidecar (/T)
            // de forma silenciosa sem abrir janelas de console (CREATE_NO_WINDOW = 0x08000000)
            let _ = std::process::Command::new("taskkill")
                .args(["/F", "/T", "/PID", &pid.to_string()])
                .creation_flags(0x08000000)
                .spawn();
        }
    }
}
