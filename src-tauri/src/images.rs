//! `wfimg://` protocol: item art served from a disk cache, downloaded once on first use.
//! On Windows the webview sees it as `http://wfimg.localhost/<imageName>`.

use std::path::Path;

use tauri::http::{Response, StatusCode, header};

use crate::http::{read_body, write_atomic};

const IMG_BASE: &str = "https://raw.githubusercontent.com/wfcd/warframe-items/master/data/img/";

fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() < 200
        && !name.contains("..")
        && name.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'-' | b'_'))
        && [".png", ".jpg", ".jpeg", ".webp"].iter().any(|ext| name.to_ascii_lowercase().ends_with(ext))
}

fn mime(name: &str) -> &'static str {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else {
        "image/png"
    }
}

fn respond(status: StatusCode, body: Vec<u8>, content_type: &str) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::CACHE_CONTROL, "public, max-age=31536000, immutable")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(body)
        .expect("static response parts are valid")
}

pub fn serve(agent: &ureq::Agent, data_dir: &Path, uri_path: &str) -> Response<Vec<u8>> {
    let name = uri_path.trim_start_matches('/');
    if !valid_name(name) {
        return respond(StatusCode::BAD_REQUEST, Vec::new(), "text/plain");
    }
    let file = data_dir.join("images").join(name);
    if let Ok(bytes) = std::fs::read(&file) {
        return respond(StatusCode::OK, bytes, mime(name));
    }

    let fetched = agent.get(format!("{IMG_BASE}{name}")).call().ok().and_then(|mut r| {
        (r.status().as_u16() == 200).then(|| read_body(&mut r, 8 * 1024 * 1024).ok()).flatten()
    });
    match fetched {
        Some(bytes) => {
            let _ = write_atomic(&file, &bytes);
            respond(StatusCode::OK, bytes, mime(name))
        }
        None => respond(StatusCode::NOT_FOUND, Vec::new(), "text/plain"),
    }
}
