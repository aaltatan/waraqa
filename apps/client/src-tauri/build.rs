fn main() {
    // The Google OAuth client values live in a git-ignored .env (see .env.example), so they never
    // land in the repository. auth.rs reads them at compile time.
    println!("cargo:rerun-if-changed=.env");

    // Naming any file above stops Cargo's default "rebuild on any change", so the icons (built into
    // the .exe) must be named too, or a new icon never reaches the app.
    println!("cargo:rerun-if-changed=icons");

    if let Ok(text) = std::fs::read_to_string(".env") {
        for line in text.lines().map(str::trim) {
            if line.is_empty() || line.starts_with('#') {
                continue;
            }

            if let Some((key, value)) = line.split_once('=') {
                println!("cargo:rustc-env={}={}", key.trim(), value.trim());
            }
        }
    }

    tauri_build::build()
}
