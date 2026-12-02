// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::{engine::general_purpose::STANDARD as BASE64_STANDARD, Engine as _};
use serde::Serialize;
use std::fs;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SavePayslipResponse {
    status: String,
    saved_path: Option<String>,
    file_name: Option<String>,
    error: Option<String>,
}

#[tauri::command]
async fn save_payslip_file(
    default_file_name: String,
    format: String,
    base64_data: String,
) -> SavePayslipResponse {
    let dialog_result = tauri::async_runtime::spawn_blocking(move || {
        let mut dialog = rfd::FileDialog::new()
            .set_title("انتخاب محل ذخیره فایل فیش حقوقی")
            .set_file_name(&default_file_name);

        dialog = match format.as_str() {
            "pdf" => dialog.add_filter("فایل PDF فیش حقوقی (*.pdf)", &["pdf"]),
            "html" => dialog.add_filter("فایل HTML فیش حقوقی (*.html)", &["html", "htm"]),
            _ => dialog.add_filter("تصویر PNG فیش حقوقی (*.png)", &["png"]),
        };

        dialog.save_file()
    })
    .await;

    let path_buf = match dialog_result {
        Ok(Some(p)) => p,
        Ok(None) => {
            return SavePayslipResponse {
                status: "cancelled".to_string(),
                saved_path: None,
                file_name: None,
                error: None,
            };
        }
        Err(e) => {
            return SavePayslipResponse {
                status: "error".to_string(),
                saved_path: None,
                file_name: None,
                error: Some(format!("خطا در باز کردن پنجره ذخیره فایل: {}", e)),
            };
        }
    };

    let bytes = match BASE64_STANDARD.decode(base64_data.trim()) {
        Ok(b) => b,
        Err(e) => {
            return SavePayslipResponse {
                status: "error".to_string(),
                saved_path: None,
                file_name: None,
                error: Some(format!("خطا در پردازش داده فایل خروجی: {}", e)),
            };
        }
    };

    match fs::write(&path_buf, bytes) {
        Ok(_) => {
            let file_name = path_buf
                .file_name()
                .and_then(|n| n.to_str())
                .map(|s| s.to_string());
            let saved_path = Some(path_buf.to_string_lossy().to_string());
            SavePayslipResponse {
                status: "saved".to_string(),
                saved_path,
                file_name,
                error: None,
            }
        }
        Err(e) => SavePayslipResponse {
            status: "error".to_string(),
            saved_path: None,
            file_name: None,
            error: Some(format!("خطا در ذخیره فایل در مسیر انتخاب‌شده: {}", e)),
        },
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeAppInfo {
    package_name: String,
    version_name: String,
    version_code: u32,
    platform: String,
    source: String,
}

#[tauri::command]
fn get_native_app_info(app: tauri::AppHandle) -> NativeAppInfo {
    let pkg = app.package_info();
    let v = &pkg.version;
    let version_code = (v.major as u32) * 10000 + (v.minor as u32) * 100 + (v.patch as u32);
    NativeAppInfo {
        package_name: app.config().identifier.clone(),
        version_name: v.to_string(),
        version_code,
        platform: "tauri-windows".to_string(),
        source: "tauri_package_info".to_string(),
    }
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![save_payslip_file, get_native_app_info])
        .run(tauri::generate_context!())
        .expect("error while running NasimPayroll Tauri desktop application");
}
