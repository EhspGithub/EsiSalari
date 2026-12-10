#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::{engine::general_purpose, Engine as _};
use rfd::FileDialog;
use std::fs;
use std::path::PathBuf;

const DEFAULT_BACKUP_FOLDER_NAME: &str = "Nasim Backups";

fn resolve_default_backup_dir_internal() -> PathBuf {
  if let Ok(exe_path) = std::env::current_exe() {
    if let Some(exe_dir) = exe_path.parent() {
      let candidate = exe_dir.join(DEFAULT_BACKUP_FOLDER_NAME);
      if verify_dir_writable(&candidate) {
        return candidate;
      }
    }
  }

  let fallback = std::env::var("APPDATA")
    .or_else(|_| std::env::var("LOCALAPPDATA"))
    .map(PathBuf::from)
    .unwrap_or_else(|_| std::env::temp_dir())
    .join("NasimPayroll")
    .join(DEFAULT_BACKUP_FOLDER_NAME);

  let _ = fs::create_dir_all(&fallback);
  fallback
}

fn verify_dir_writable(dir: &PathBuf) -> bool {
  if fs::create_dir_all(dir).is_err() {
    return false;
  }
  let probe = dir.join(".nasim_write_probe.tmp");
  if fs::write(&probe, b"ok").is_ok() {
    let _ = fs::remove_file(&probe);
    true
  } else {
    false
  }
}

#[tauri::command]
fn get_default_backup_dir() -> String {
  resolve_default_backup_dir_internal()
    .to_string_lossy()
    .to_string()
}

#[tauri::command]
fn select_backup_dir(current_dir: Option<String>) -> Result<Option<String>, String> {
  let mut dialog = FileDialog::new().set_title("انتخاب پوشه ذخیره فایل‌های پشتیبان خودکار نسیم");
  if let Some(dir_str) = current_dir {
    let p = PathBuf::from(&dir_str);
    if p.exists() && p.is_dir() {
      dialog = dialog.set_directory(p);
    }
  }

  if let Some(chosen) = dialog.pick_folder() {
    if !verify_dir_writable(&chosen) {
      return Err("پوشه انتخاب‌شده مجوز نوشتن (Write Permission) ندارد. لطفاً پوشه دیگری انتخاب کنید.".to_string());
    }
    Ok(Some(chosen.to_string_lossy().to_string()))
  } else {
    Ok(None)
  }
}

#[tauri::command]
fn write_auto_backup_file(
  directory_path: String,
  file_name: String,
  content: String,
) -> Result<String, String> {
  if content.trim().len() < 10 {
    return Err("محتوای فایل پشتیبان معتبر نیست.".to_string());
  }

  let target_dir = if directory_path.trim().is_empty()
    || directory_path.contains("پوشه برنامه")
    || directory_path.contains("پوشه پیش‌فرض")
  {
    resolve_default_backup_dir_internal()
  } else {
    PathBuf::from(directory_path.trim())
  };

  fs::create_dir_all(&target_dir)
    .map_err(|e| format!("خطا در ایجاد یا دسترسی به پوشه پشتیبان: {}", e))?;

  let safe_name = PathBuf::from(&file_name)
    .file_name()
    .and_then(|n| n.to_str())
    .unwrap_or("NasimPayroll-AutoBackup.json")
    .to_string();

  let final_path = target_dir.join(&safe_name);
  let tmp_path = target_dir.join(format!("{}.tmp", safe_name));

  // Atomic write via temporary file then rename
  fs::write(&tmp_path, content.as_bytes())
    .map_err(|e| format!("خطا در نوشتن فایل موقت پشتیبان: {}", e))?;
  fs::rename(&tmp_path, &final_path)
    .map_err(|e| format!("خطا در نهایی‌سازی فایل پشتیبان: {}", e))?;

  Ok(target_dir.to_string_lossy().to_string())
}

#[tauri::command]
fn save_export_file(
  default_filename: String,
  base64_data: String,
  extension: String,
) -> Result<bool, String> {
  let ext_lower = extension.trim().trim_start_matches('.').to_lowercase();
  let filter_name = match ext_lower.as_str() {
    "pdf" => "فایل PDF (*.pdf)",
    "png" => "تصویر PNG (*.png)",
    "csv" => "فایل اکسل CSV (*.csv)",
    "json" => "فایل پشتیبان JSON (*.json)",
    "html" | "htm" => "فایل وب HTML (*.html)",
    _ => "فایل خروجی",
  };

  let mut dialog = FileDialog::new().set_file_name(&default_filename);
  if !ext_lower.is_empty() {
    dialog = dialog.add_filter(filter_name, &[ext_lower.as_str()]);
  }

  if let Some(target_path) = dialog.save_file() {
    let bytes = general_purpose::STANDARD
      .decode(base64_data.trim())
      .map_err(|e| format!("خطا در رمزگشایی داده فایل: {}", e))?;

    fs::write(&target_path, bytes)
      .map_err(|e| format!("خطا در ذخیره فایل روی دیسک: {}", e))?;

    Ok(true)
  } else {
    Ok(false)
  }
}

#[tauri::command]
fn save_and_open_pdf_for_print(
  default_filename: String,
  base64_data: String,
) -> Result<bool, String> {
  let bytes = general_purpose::STANDARD
    .decode(base64_data.trim())
    .map_err(|e| format!("خطا در رمزگشایی داده PDF: {}", e))?;

  let safe_name: String = default_filename
    .chars()
    .map(|c| {
      if c.is_alphanumeric() || c == '-' || c == '_' || c == '.' || (c as u32) > 127 {
        c
      } else {
        '_'
      }
    })
    .collect();

  let final_name = if safe_name.to_lowercase().ends_with(".pdf") {
    safe_name
  } else {
    format!("{}.pdf", safe_name)
  };

  let mut temp_path: PathBuf = std::env::temp_dir();
  temp_path.push(format!("NasimPayroll_{}", final_name));

  fs::write(&temp_path, bytes)
    .map_err(|e| format!("خطا در ایجاد فایل موقت چاپ: {}", e))?;

  #[cfg(target_os = "windows")]
  {
    std::process::Command::new("cmd")
      .args(["/C", "start", "", &temp_path.to_string_lossy()])
      .spawn()
      .map_err(|e| format!("خطا در باز کردن نمایشگر PDF ویندوز: {}", e))?;
  }

  #[cfg(target_os = "macos")]
  {
    std::process::Command::new("open")
      .arg(&temp_path)
      .spawn()
      .map_err(|e| format!("خطا در باز کردن فایل PDF: {}", e))?;
  }

  #[cfg(target_os = "linux")]
  {
    std::process::Command::new("xdg-open")
      .arg(&temp_path)
      .spawn()
      .map_err(|e| format!("خطا در باز کردن فایل PDF: {}", e))?;
  }

  Ok(true)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SmsHttpResponse {
  ok: bool,
  status: u16,
  body_text: String,
  error: Option<String>,
}

const ALLOWED_SMS_HOSTS: &[&str] = &[
  "edge.ippanel.com",
  "api2.ippanel.com",
  "rest.ippanel.com",
  "ippanel.com",
  "api.kavenegar.com",
  "api.sms.ir",
  "rest.payamak-panel.com",
];

fn resolve_sms_vault_path() -> PathBuf {
  let base = std::env::var("APPDATA")
    .or_else(|_| std::env::var("LOCALAPPDATA"))
    .map(PathBuf::from)
    .unwrap_or_else(|_| std::env::temp_dir())
    .join("NasimPayroll");
  let _ = fs::create_dir_all(&base);
  base.join(".nasim_sms_vault")
}

fn read_sms_secret_internal() -> Option<String> {
  let path = resolve_sms_vault_path();
  let encoded = fs::read_to_string(path).ok()?;
  let decoded = general_purpose::STANDARD.decode(encoded.trim()).ok()?;
  let text = String::from_utf8(decoded).ok()?;
  let trimmed = text.trim().to_string();
  if trimmed.len() >= 8 {
    Some(trimmed)
  } else {
    None
  }
}

fn validate_sms_url_tauri(raw_url: &str) -> Result<String, String> {
  let trimmed = raw_url.trim();
  if !trimmed.starts_with("https://") {
    return Err("آدرس درگاه پیامک باید با پروتکل امن HTTPS شروع شود.".to_string());
  }
  let without_scheme = &trimmed["https://".len()..];
  let authority = without_scheme.split('/').next().unwrap_or("");
  let host = authority.split(':').next().unwrap_or("").to_lowercase();
  let allowed = ALLOWED_SMS_HOSTS
    .iter()
    .any(|h| host == *h || host.ends_with(&format!(".{}", h)));
  if !allowed {
    return Err(format!("دامنه «{}» در فهرست درگاه‌های مجاز پیامک نیست.", host));
  }
  Ok(trimmed.to_string())
}

#[tauri::command]
fn save_sms_credential(api_key: String) -> Result<bool, String> {
  let cleaned = api_key.trim();
  if cleaned.len() < 8 {
    return Err("کلید دسترسی باید حداقل ۸ کاراکتر باشد.".to_string());
  }
  let path = resolve_sms_vault_path();
  let encoded = general_purpose::STANDARD.encode(cleaned.as_bytes());
  fs::write(&path, encoded).map_err(|_| "خطا در ذخیره‌سازی امن کلید پیامک.".to_string())?;
  Ok(true)
}

#[tauri::command]
fn has_sms_credential() -> bool {
  read_sms_secret_internal().is_some()
}

#[tauri::command]
fn clear_sms_credential() -> bool {
  let path = resolve_sms_vault_path();
  let _ = fs::remove_file(path);
  true
}

#[tauri::command]
fn sms_http_request(
  url: String,
  method: String,
  body_json: Option<String>,
) -> SmsHttpResponse {
  let secret = match read_sms_secret_internal() {
    Some(s) => s,
    None => {
      return SmsHttpResponse {
        ok: false,
        status: 401,
        body_text: String::new(),
        error: Some("کلید دسترسی (API Key) سرویس پیامکی ثبت نشده است.".to_string()),
      };
    }
  };

  let safe_url = match validate_sms_url_tauri(&url) {
    Ok(u) => u,
    Err(e) => {
      return SmsHttpResponse {
        ok: false,
        status: 400,
        body_text: String::new(),
        error: Some(e),
      };
    }
  };

  let agent = ureq::AgentBuilder::new()
    .timeout(std::time::Duration::from_secs(15))
    .build();

  let req_result = if method.eq_ignore_ascii_case("POST") {
    let payload = body_json.unwrap_or_else(|| "{}".to_string());
    agent
      .post(&safe_url)
      .set("Authorization", &secret)
      .set("Content-Type", "application/json")
      .set("Accept", "application/json")
      .send_string(&payload)
  } else {
    agent
      .get(&safe_url)
      .set("Authorization", &secret)
      .set("Accept", "application/json")
      .call()
  };

  match req_result {
    Ok(resp) => {
      let status = resp.status();
      let body_text = resp.into_string().unwrap_or_default();
      SmsHttpResponse {
        ok: (200..300).contains(&status),
        status,
        body_text,
        error: None,
      }
    }
    Err(ureq::Error::Status(status, resp)) => {
      let body_text = resp.into_string().unwrap_or_default();
      SmsHttpResponse {
        ok: false,
        status,
        body_text,
        error: Some(format!("خطای HTTP {} از درگاه پیامک", status)),
      }
    }
    Err(_) => SmsHttpResponse {
      ok: false,
      status: 0,
      body_text: String::new(),
      error: Some("خطا در برقراری ارتباط اینترنتی با درگاه پیامک.".to_string()),
    },
  }
}

fn main() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![
      save_export_file,
      save_and_open_pdf_for_print,
      get_default_backup_dir,
      select_backup_dir,
      write_auto_backup_file,
      save_sms_credential,
      has_sms_credential,
      clear_sms_credential,
      sms_http_request
    ])
    .run(tauri::generate_context!())
    .expect("خطا در اجرای نسخه دسکتاپ سامانه حقوق و دستمزد نسیم");
}
