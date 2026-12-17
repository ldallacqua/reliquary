//! Everything the one installer file carries (docs/desktop.md, "The installer"):
//!
//! - the app: `RELIQUARY_APP_EXE` names a release build of reliquary.exe, packed here with zstd.
//!   Without it (`cargo check`, clippy) the payload is empty, and the installer refuses to run.
//! - the version, from src-tauri/tauri.conf.json, so the installer and the app always agree.
//! - the page (ui/index.html) with its fonts inlined: the window never touches the network.
//! - Windows resources: Reliquary's icon, the version, and a manifest that runs it as the user
//!   (Windows guesses "setup" in a name means an administrator is needed; it isn't).
use std::{env, fs, path::Path};

fn main() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let out = Path::new(&env::var("OUT_DIR").unwrap()).to_path_buf();

    // The app.
    println!("cargo:rerun-if-env-changed=RELIQUARY_APP_EXE");
    let (payload, size) = match env::var("RELIQUARY_APP_EXE").ok().filter(|p| !p.is_empty()) {
        Some(exe) => {
            println!("cargo:rerun-if-changed={exe}");
            let bytes = fs::read(&exe).unwrap_or_else(|e| panic!("RELIQUARY_APP_EXE {exe}: {e}"));
            let packed = zstd::bulk::compress(&bytes, 19).expect("zstd");
            (packed, bytes.len() as u64)
        }
        None => (Vec::new(), 0),
    };
    fs::write(out.join("app.zst"), payload).unwrap();
    println!("cargo:rustc-env=RELIQUARY_APP_SIZE={size}");

    // The version.
    let conf_path = root.join("../src-tauri/tauri.conf.json");
    println!("cargo:rerun-if-changed={}", conf_path.display());
    let conf: serde_json::Value = serde_json::from_slice(&fs::read(&conf_path).unwrap()).unwrap();
    let version = conf["version"].as_str().expect("tauri.conf.json has a version").to_string();
    println!("cargo:rustc-env=RELIQUARY_VERSION={version}");

    // The page, with every font it names under node_modules inlined.
    let page_path = root.join("ui/index.html");
    println!("cargo:rerun-if-changed={}", page_path.display());
    let mut page = fs::read_to_string(&page_path).unwrap();
    while let Some(start) = page.find("url(\"../../node_modules/") {
        let from = start + "url(\"".len();
        let end = from + page[from..].find('"').expect("closing quote");
        let file = root.join("ui").join(&page[from..end]);
        let inlined = match fs::read(&file) {
            Ok(bytes) => format!("url(\"data:font/woff2;base64,{}\"", base64(&bytes)),
            // Fonts not installed (no `pnpm install`): the page falls back to Windows' own.
            Err(_) => "url(\"about:blank\"".to_string(),
        };
        page.replace_range(start..end + 1, &inlined);
    }
    fs::write(out.join("index.html"), page).unwrap();

    // Windows resources.
    let icon = root.join("../src-tauri/icons/icon.ico");
    println!("cargo:rerun-if-changed={}", icon.display());
    let mut n = [0u64; 4];
    for (i, part) in version.split('.').take(3).enumerate() {
        n[i] = part.parse().unwrap_or(0);
    }
    let packed_version = n[0] << 48 | n[1] << 32 | n[2] << 16;
    let mut res = winresource::WindowsResource::new();
    res.set_icon_with_id(icon.to_str().unwrap(), "1");
    res.set("ProductName", "Reliquary");
    res.set("FileDescription", "Reliquary Setup");
    res.set("CompanyName", "ldallacqua");
    res.set("ProductVersion", &version);
    res.set("FileVersion", &version);
    res.set_version_info(winresource::VersionInfo::PRODUCTVERSION, packed_version);
    res.set_version_info(winresource::VersionInfo::FILEVERSION, packed_version);
    res.set_manifest(
        r#"<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security>
  </trustInfo>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness>
    </windowsSettings>
  </application>
  <dependency><dependentAssembly>
    <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0"
      processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/>
  </dependentAssembly></dependency>
</assembly>"#,
    );
    res.compile().expect("Windows resources (icon, version, manifest)");
}

fn base64(bytes: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for c in bytes.chunks(3) {
        let b = [c[0], *c.get(1).unwrap_or(&0), *c.get(2).unwrap_or(&0)];
        let v = (b[0] as u32) << 16 | (b[1] as u32) << 8 | b[2] as u32;
        s.push(T[(v >> 18) as usize & 63] as char);
        s.push(T[(v >> 12) as usize & 63] as char);
        s.push(if c.len() > 1 { T[(v >> 6) as usize & 63] as char } else { '=' });
        s.push(if c.len() > 2 { T[v as usize & 63] as char } else { '=' });
    }
    s
}
