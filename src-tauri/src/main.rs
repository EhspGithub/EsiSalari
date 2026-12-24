#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod payroll;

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

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeSaveDialogResponse {
  status: String,
  saved_path: Option<String>,
  file_name: Option<String>,
  error: Option<String>,
}

fn sanitize_windows_export_filename(raw: &str, ext_lower: &str) -> String {
  let raw_path = PathBuf::from(raw.trim());
  let base = raw_path
    .file_name()
    .and_then(|n| n.to_str())
    .unwrap_or("NasimPayroll-Export");
  let cleaned: String = base
    .chars()
    .filter(|c| !matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
    .collect::<String>()
    .trim()
    .to_string();
  let mut final_name = if cleaned.is_empty() {
    "NasimPayroll-Export".to_string()
  } else {
    cleaned
  };
  if !ext_lower.is_empty() {
    let expected_suffix = format!(".{}", ext_lower);
    if !final_name.to_lowercase().ends_with(&expected_suffix) {
      final_name.push_str(&expected_suffix);
    }
  }
  final_name
}

#[tauri::command]
fn save_payslip_file(
  default_file_name: String,
  format: String,
  base64_data: String,
) -> NativeSaveDialogResponse {
  let ext_lower = format.trim().trim_start_matches('.').to_lowercase();
  let safe_name = sanitize_windows_export_filename(&default_file_name, &ext_lower);
  let (filter_name, filter_exts): (&str, &[&str]) = match ext_lower.as_str() {
    "pdf" => ("فایل PDF (*.pdf)", &["pdf"]),
    "png" => ("تصویر PNG (*.png)", &["png"]),
    "html" | "htm" => ("فایل وب HTML (*.html)", &["html", "htm"]),
    "csv" => ("فایل اکسل CSV (*.csv)", &["csv"]),
    "json" => ("فایل پشتیبان JSON (*.json)", &["json"]),
    _ => ("فایل خروجی", &["*"]),
  };

  let mut dialog = FileDialog::new()
    .set_title("ذخیره فایل خروجی — حقوق و دستمزد نسیم")
    .set_file_name(&safe_name);
  if !ext_lower.is_empty() {
    dialog = dialog.add_filter(filter_name, filter_exts);
  }

  let Some(mut target_path) = dialog.save_file() else {
    return NativeSaveDialogResponse {
      status: "cancelled".to_string(),
      saved_path: None,
      file_name: Some(safe_name),
      error: None,
    };
  };

  if !ext_lower.is_empty() && target_path.extension().is_none() {
    target_path.set_extension(&ext_lower);
  }

  let bytes = match general_purpose::STANDARD.decode(base64_data.trim()) {
    Ok(b) => b,
    Err(e) => {
      return NativeSaveDialogResponse {
        status: "error".to_string(),
        saved_path: None,
        file_name: None,
        error: Some(format!("خطا در رمزگشایی داده فایل خروجی: {}", e)),
      };
    }
  };

  if let Err(e) = fs::write(&target_path, &bytes) {
    return NativeSaveDialogResponse {
      status: "error".to_string(),
      saved_path: None,
      file_name: None,
      error: Some(format!("خطا در ذخیره فایل در مسیر انتخاب‌شده: {}", e)),
    };
  }

  let saved_file_name = target_path
    .file_name()
    .and_then(|n| n.to_str())
    .unwrap_or(&safe_name)
    .to_string();

  NativeSaveDialogResponse {
    status: "saved".to_string(),
    saved_path: Some(target_path.to_string_lossy().to_string()),
    file_name: Some(saved_file_name),
    error: None,
  }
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
  "farazsms.com",
  "api.farazsms.com",
  "modirpayamak.com",
  "api.modirpayamak.com",
  "tabansms.com",
  "api.tabansms.com",
  "api.sms.ir",
  "ws.sms.ir",
  "sms.ir",
  "rest.payamak-panel.com",
  "api.payamak-panel.com",
  "console.melipayamak.com",
  "melipayamak.com",
  "api.kavenegar.com",
];

fn normalize_provider_id_tauri(raw: Option<String>) -> String {
  let id = raw.unwrap_or_else(|| "faraz_sms".to_string()).trim().to_lowercase();
  if id.len() >= 2
    && id.len() <= 32
    && id
      .chars()
      .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
  {
    id
  } else {
    "faraz_sms".to_string()
  }
}

fn resolve_sms_vault_path() -> PathBuf {
  let base = std::env::var("APPDATA")
    .or_else(|_| std::env::var("LOCALAPPDATA"))
    .map(PathBuf::from)
    .unwrap_or_else(|_| std::env::temp_dir())
    .join("NasimPayroll");
  let _ = fs::create_dir_all(&base);
  base.join(".nasim_sms_vault")
}

fn read_sms_secrets_map_internal() -> std::collections::HashMap<String, String> {
  let mut map = std::collections::HashMap::new();
  let path = resolve_sms_vault_path();
  if let Ok(encoded) = fs::read_to_string(path) {
    if let Ok(decoded) = general_purpose::STANDARD.decode(encoded.trim()) {
      if let Ok(text) = String::from_utf8(decoded) {
        let trimmed = text.trim();
        if trimmed.starts_with('{') {
          if let Ok(parsed) =
            serde_json::from_str::<std::collections::HashMap<String, String>>(trimmed)
          {
            return parsed;
          }
        }
        if trimmed.len() >= 6 {
          map.insert("faraz_sms".to_string(), trimmed.to_string());
        }
      }
    }
  }
  map
}

fn write_sms_secrets_map_internal(
  map: &std::collections::HashMap<String, String>,
) -> Result<(), String> {
  let path = resolve_sms_vault_path();
  let json = serde_json::to_string(map).map_err(|_| "خطا در سریال‌سازی مخزن کلید پیامک.".to_string())?;
  let encoded = general_purpose::STANDARD.encode(json.as_bytes());
  fs::write(&path, encoded).map_err(|_| "خطا در ذخیره‌سازی امن کلید پیامک.".to_string())
}

fn read_sms_secret_internal(provider_id: Option<String>) -> Option<String> {
  let pid = normalize_provider_id_tauri(provider_id);
  let map = read_sms_secrets_map_internal();
  if let Some(val) = map.get(&pid) {
    let t = val.trim();
    if t.len() >= 6 {
      return Some(t.to_string());
    }
  }
  if (pid == "ippanel" || pid == "modirpayamak" || pid == "tabannegar") {
    if let Some(val) = map.get("faraz_sms") {
      let t = val.trim();
      if t.len() >= 6 {
        return Some(t.to_string());
      }
    }
  }
  None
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
fn save_sms_credential(api_key: String, provider_id: Option<String>) -> Result<bool, String> {
  let cleaned = api_key.trim();
  if cleaned.len() < 6 {
    return Err("کلید دسترسی / رمز وب‌سرویس باید حداقل ۶ کاراکتر باشد.".to_string());
  }
  let pid = normalize_provider_id_tauri(provider_id);
  let mut map = read_sms_secrets_map_internal();
  map.insert(pid, cleaned.to_string());
  write_sms_secrets_map_internal(&map)?;
  Ok(true)
}

#[tauri::command]
fn has_sms_credential(provider_id: Option<String>) -> bool {
  read_sms_secret_internal(provider_id).is_some()
}

#[tauri::command]
fn clear_sms_credential(provider_id: Option<String>) -> bool {
  let pid = normalize_provider_id_tauri(provider_id);
  let mut map = read_sms_secrets_map_internal();
  map.remove(&pid);
  let _ = write_sms_secrets_map_internal(&map);
  true
}

#[tauri::command]
fn sms_http_request(
  url: String,
  method: String,
  body_json: Option<String>,
  provider_id: Option<String>,
  auth_mode: Option<String>,
  custom_header_name: Option<String>,
  username: Option<String>,
) -> SmsHttpResponse {
  let secret = match read_sms_secret_internal(provider_id) {
    Some(s) => s,
    None => {
      return SmsHttpResponse {
        ok: false,
        status: 401,
        body_text: String::new(),
        error: Some("کلید دسترسی (API Key) یا رمز وب‌سرویس ثبت نشده است.".to_string()),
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

  let mode = auth_mode.unwrap_or_else(|| "authorization_header".to_string());

  let agent = ureq::AgentBuilder::new()
    .timeout(std::time::Duration::from_secs(15))
    .build();

  let req_result = if method.eq_ignore_ascii_case("POST") {
    let mut payload = body_json.unwrap_or_else(|| "{}".to_string());
    if mode == "body_password" {
      if let Ok(mut json_val) = serde_json::from_str::<serde_json::Value>(&payload) {
        if let Some(obj) = json_val.as_object_mut() {
          if let Some(u) = username {
            if !u.trim().is_empty() {
              obj.insert(
                "username".to_string(),
                serde_json::Value::String(u.trim().to_string()),
              );
            }
          }
          obj.insert("password".to_string(), serde_json::Value::String(secret.clone()));
          if let Ok(updated) = serde_json::to_string(&json_val) {
            payload = updated;
          }
        }
      }
    }
    let mut req = agent
      .post(&safe_url)
      .set("Content-Type", "application/json")
      .set("Accept", "application/json");
    if mode == "x_api_key_header" {
      req = req.set("X-API-KEY", &secret);
    } else if mode == "custom_header" {
      if let Some(hdr) = custom_header_name {
        let h = hdr.trim();
        if !h.is_empty() {
          req = req.set(h, &secret);
        }
      }
    } else if mode != "body_password" {
      req = req.set("Authorization", &secret);
    }
    req.send_string(&payload)
  } else {
    let mut req = agent.get(&safe_url).set("Accept", "application/json");
    if mode == "x_api_key_header" {
      req = req.set("X-API-KEY", &secret);
    } else if mode == "custom_header" {
      if let Some(hdr) = custom_header_name {
        let h = hdr.trim();
        if !h.is_empty() {
          req = req.set(h, &secret);
        }
      }
    } else if mode != "body_password" {
      req = req.set("Authorization", &secret);
    }
    req.call()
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

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeAppInfoResponse {
  package_name: String,
  version_name: String,
  version_code: u64,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateDownloadResponse {
  ok: bool,
  sha256: Option<String>,
  message: Option<String>,
  error: Option<String>,
}

fn compute_tauri_version_code(ver: &str) -> u64 {
  let clean = ver.trim().trim_start_matches('v').trim_start_matches('V');
  let parts: Vec<u64> = clean
    .split('.')
    .map(|p| p.parse::<u64>().unwrap_or(0))
    .collect();
  let major = parts.first().copied().unwrap_or(1);
  let minor = parts.get(1).copied().unwrap_or(0);
  let patch = parts.get(2).copied().unwrap_or(0);
  major * 10000 + minor * 100 + patch
}

// Pure-Rust FIPS 180-4 SHA-256 implementation (zero external crate dependency)
fn compute_sha256_hex(data: &[u8]) -> String {
  const K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  let mut h: [u32; 8] = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  let bit_len = (data.len() as u64).wrapping_mul(8);
  let mut msg = data.to_vec();
  msg.push(0x80);
  while (msg.len() % 64) != 56 {
    msg.push(0x00);
  }
  msg.extend_from_slice(&bit_len.to_be_bytes());

  for chunk in msg.chunks_exact(64) {
    let mut w = [0u32; 64];
    for i in 0..16 {
      w[i] = u32::from_be_bytes([
        chunk[i * 4],
        chunk[i * 4 + 1],
        chunk[i * 4 + 2],
        chunk[i * 4 + 3],
      ]);
    }
    for i in 16..64 {
      let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
      let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
      w[i] = w[i - 16]
        .wrapping_add(s0)
        .wrapping_add(w[i - 7])
        .wrapping_add(s1);
    }
    let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
    for i in 0..64 {
      let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
      let ch = (e & f) ^ ((!e) & g);
      let temp1 = hh
        .wrapping_add(s1)
        .wrapping_add(ch)
        .wrapping_add(K[i])
        .wrapping_add(w[i]);
      let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
      let maj = (a & b) ^ (a & c) ^ (b & c);
      let temp2 = s0.wrapping_add(maj);

      hh = g;
      g = f;
      f = e;
      e = d.wrapping_add(temp1);
      d = c;
      c = b;
      b = a;
      a = temp1.wrapping_add(temp2);
    }
    h[0] = h[0].wrapping_add(a);
    h[1] = h[1].wrapping_add(b);
    h[2] = h[2].wrapping_add(c);
    h[3] = h[3].wrapping_add(d);
    h[4] = h[4].wrapping_add(e);
    h[5] = h[5].wrapping_add(f);
    h[6] = h[6].wrapping_add(g);
    h[7] = h[7].wrapping_add(hh);
  }
  let mut out = String::with_capacity(64);
  for word in h {
    out.push_str(&format!("{:08x}", word));
  }
  out
}

#[tauri::command]
fn get_native_app_info() -> NativeAppInfoResponse {
  let version_name = env!("CARGO_PKG_VERSION").to_string();
  let version_code = compute_tauri_version_code(&version_name);
  NativeAppInfoResponse {
    package_name: "ir.nasim.payroll.tauri".to_string(),
    version_name,
    version_code,
  }
}

#[tauri::command]
fn download_and_install_update(
  download_url: String,
  file_name: String,
  expected_sha256: Option<String>,
  expected_size_bytes: Option<u64>,
) -> UpdateDownloadResponse {
  let trimmed_url = download_url.trim();
  if !trimmed_url.starts_with("https://github.com/EhspGithub/EsiSalari/releases/download/") {
    return UpdateDownloadResponse {
      ok: false,
      sha256: None,
      message: None,
      error: Some("آدرس فایل بروزرسانی متعلق به مخزن رسمی پروژه نیست.".to_string()),
    };
  }

  let safe_name = PathBuf::from(file_name.trim())
    .file_name()
    .and_then(|n| n.to_str())
    .unwrap_or("")
    .to_string();

  let valid_name = safe_name.starts_with("NasimPayroll-")
    && safe_name.to_lowercase().ends_with(".exe")
    && safe_name
      .chars()
      .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.');

  if !valid_name {
    return UpdateDownloadResponse {
      ok: false,
      sha256: None,
      message: None,
      error: Some("نام فایل نصبی بروزرسانی ویندوز معتبر نیست.".to_string()),
    };
  }

  let updates_dir = std::env::var("LOCALAPPDATA")
    .or_else(|_| std::env::var("APPDATA"))
    .map(PathBuf::from)
    .unwrap_or_else(|_| std::env::temp_dir())
    .join("NasimPayroll")
    .join("updates");

  if let Err(e) = fs::create_dir_all(&updates_dir) {
    return UpdateDownloadResponse {
      ok: false,
      sha256: None,
      message: None,
      error: Some(format!("خطا در ایجاد پوشه بروزرسانی: {}", e)),
    };
  }

  let final_path = updates_dir.join(&safe_name);
  let tmp_path = updates_dir.join(format!("{}.tmp", safe_name));

  let agent = ureq::AgentBuilder::new()
    .timeout(std::time::Duration::from_secs(120))
    .build();

  let resp = match agent
    .get(trimmed_url)
    .set("User-Agent", "NasimPayroll-Tauri-Updater")
    .call()
  {
    Ok(r) => r,
    Err(_) => {
      return UpdateDownloadResponse {
        ok: false,
        sha256: None,
        message: None,
        error: Some("خطا در اتصال اینترنتی برای دریافت بسته بروزرسانی.".to_string()),
      };
    }
  };

  let mut bytes: Vec<u8> = Vec::new();
  if std::io::Read::read_to_end(&mut resp.into_reader(), &mut bytes).is_err() {
    return UpdateDownloadResponse {
      ok: false,
      sha256: None,
      message: None,
      error: Some("قطع ارتباط هنگام دریافت فایل بروزرسانی (نسخه فعلی بدون تغییر باقی ماند).".to_string()),
    };
  }

  if bytes.len() < 1024 {
    return UpdateDownloadResponse {
      ok: false,
      sha256: None,
      message: None,
      error: Some("فایل دریافت‌شده ناقص یا خالی است.".to_string()),
    };
  }

  if let Some(exp_size) = expected_size_bytes {
    if exp_size > 0 && (bytes.len() as u64) != exp_size {
      return UpdateDownloadResponse {
        ok: false,
        sha256: None,
        message: None,
        error: Some("حجم فایل دریافتی با حجم اصلی بسته مطابقت ندارد.".to_string()),
      };
    }
  }

  // بررسی امضای سرآیند فایل اجرایی ویندوز (MZ)
  if bytes[0] != 0x4d || bytes[1] != 0x5a {
    return UpdateDownloadResponse {
      ok: false,
      sha256: None,
      message: None,
      error: Some("ساختار فایل نصبی ویندوز معتبر نیست.".to_string()),
    };
  }

  let computed_sha = compute_sha256_hex(&bytes);
  if let Some(exp_raw) = expected_sha256 {
    let cleaned = exp_raw
      .trim()
      .trim_start_matches("sha256:")
      .trim_start_matches("SHA256:")
      .to_lowercase();
    if !cleaned.is_empty() && computed_sha != cleaned {
      return UpdateDownloadResponse {
        ok: false,
        sha256: Some(computed_sha),
        message: None,
        error: Some("عدم تطابق امضای SHA-256 فایل دریافتی! نصب به دلایل امنیتی متوقف شد.".to_string()),
      };
    }
  }

  if fs::write(&tmp_path, &bytes).is_err() || fs::rename(&tmp_path, &final_path).is_err() {
    let _ = fs::remove_file(&tmp_path);
    return UpdateDownloadResponse {
      ok: false,
      sha256: Some(computed_sha),
      message: None,
      error: Some("خطا در ذخیره فایل بروزرسانی روی دیسک.".to_string()),
    };
  }

  #[cfg(target_os = "windows")]
  {
    if let Err(e) = std::process::Command::new(&final_path).spawn() {
      return UpdateDownloadResponse {
        ok: false,
        sha256: Some(computed_sha),
        message: None,
        error: Some(format!("خطا در اجرای نصب‌کننده بروزرسانی: {}", e)),
      };
    }
  }

  UpdateDownloadResponse {
    ok: true,
    sha256: Some(computed_sha),
    message: Some("بسته بروزرسانی با موفقیت دریافت، امضای SHA-256 آن تأیید و نصب‌کننده مستقیم اجرا شد.".to_string()),
    error: None,
  }
}

#[tauri::command]
async fn seniority_source() -> Result<String, String> {
  tauri::async_runtime::spawn_blocking(|| -> Result<String, String> {
    use std::io::Read;
    let response = ureq::AgentBuilder::new()
      .timeout(std::time::Duration::from_secs(15))
      .redirects(0)
      .build()
      .get("https://bidbarg.net/blog/base-annuities/")
      .call().map_err(|e| e.to_string())?;
    if response.status() != 200 {
      return Err("Seniority table unavailable".into());
    }
    let mut html = String::new();
    response.into_reader().take(3_000_001).read_to_string(&mut html)
      .map_err(|e| e.to_string())?;
    if html.len() > 3_000_000 {
      return Err("Seniority source too large".into());
    }
    Ok(html)
  }).await.map_err(|e| e.to_string())?
}

fn main() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![
      payroll::payroll_read,
      payroll::payroll_write,
      seniority_source,
      save_payslip_file,
      save_export_file,
      save_and_open_pdf_for_print,
      get_default_backup_dir,
      select_backup_dir,
      write_auto_backup_file,
      save_sms_credential,
      has_sms_credential,
      clear_sms_credential,
      sms_http_request,
      get_native_app_info,
      download_and_install_update
    ])
    .run(tauri::generate_context!())
    .expect("خطا در اجرای نسخه دسکتاپ سامانه حقوق و دستمزد نسیم");
}
