//! Saves the page as an A4 PDF with WebView2's own print-to-PDF, with the browser's
//! header and footer (date, time, app title, web address) switched off, then opens it.
//! The print dialog's own "Headers and footers" option cannot be turned off from the page.

use tauri::{AppHandle, Manager, WebviewWindow};

#[tauri::command]
pub async fn save_pdf(app: AppHandle, window: WebviewWindow, file_name: String, landscape: bool) -> Result<String, String> {
    #[cfg(windows)]
    {
        use std::sync::mpsc;
        use tauri_plugin_opener::OpenerExt;
        use webview2_com::Microsoft::Web::WebView2::Win32::*;
        use webview2_com::PrintToPdfCompletedHandler;
        use windows::core::{Interface, HSTRING};

        let dir = app.path().download_dir().map_err(|e| e.to_string())?;
        let stem: String = file_name
            .trim_end_matches(".pdf")
            .chars()
            .map(|c| if "\\/:*?\"<>|".contains(c) || c.is_control() { '_' } else { c })
            .take(120)
            .collect();
        let stem = if stem.trim().is_empty() { "Document".to_string() } else { stem };
        let mut path = dir.join(format!("{stem}.pdf"));
        let mut n = 2;
        while path.exists() {
            path = dir.join(format!("{stem} ({n}).pdf"));
            n += 1;
        }

        let (tx, rx) = mpsc::channel::<Result<(), String>>();
        let target = path.to_string_lossy().to_string();
        window
            .with_webview(move |wv| {
                let done = tx.clone();
                let start = || -> windows::core::Result<()> {
                    unsafe {
                        let core: ICoreWebView2_7 = wv.controller().CoreWebView2()?.cast()?;
                        let env: ICoreWebView2Environment6 = wv.environment().cast()?;
                        let settings = env.CreatePrintSettings()?;
                        settings.SetOrientation(if landscape {
                            COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE
                        } else {
                            COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT
                        })?;
                        settings.SetPageWidth(8.27)?; // A4, in inches
                        settings.SetPageHeight(11.69)?;
                        settings.SetMarginTop(0.0)?; // the page draws its own white border
                        settings.SetMarginBottom(0.0)?;
                        settings.SetMarginLeft(0.0)?;
                        settings.SetMarginRight(0.0)?;
                        settings.SetShouldPrintBackgrounds(true)?;
                        settings.SetShouldPrintHeaderAndFooter(false)?;
                        let handler = PrintToPdfCompletedHandler::create(Box::new(move |result, ok| {
                            let _ = done.send(match result {
                                Ok(()) if ok => Ok(()),
                                Ok(()) => Err("The PDF could not be made.".to_string()),
                                Err(e) => Err(e.to_string()),
                            });
                            Ok(())
                        }));
                        core.PrintToPdf(&HSTRING::from(target.as_str()), &settings, &handler)
                    }
                };
                if let Err(e) = start() {
                    let _ = tx.send(Err(e.to_string()));
                }
            })
            .map_err(|e| e.to_string())?;

        rx.recv_timeout(std::time::Duration::from_secs(90))
            .map_err(|_| "Making the PDF took too long.".to_string())??;

        let saved = path.to_string_lossy().to_string();
        let _ = app.opener().open_path(saved.clone(), None::<&str>);
        Ok(saved)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, window, file_name, landscape);
        Err("Saving PDF directly works only on Windows.".to_string())
    }
}
