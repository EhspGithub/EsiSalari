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

fn main() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![
      save_export_file,
      save_and_open_pdf_for_print,
      get_default_backup_dir,
      select_backup_dir,
      write_auto_backup_file
    ])
    .run(tauri::generate_context!())
    .expect("خطا در اجرای نسخه دسکتاپ سامانه حقوق و دستمزد نسیم");
}
