use std::fs::{File, OpenOptions};
use std::io;
use std::path::Path;

use fs2::FileExt;

const PROCESS_LOCK_FILE: &str = ".clonebench-instance.lock";

/// Acquire the app-data process lock before opening or recovering the database.
///
/// The returned file owns the OS lock. Callers must retain it for the complete
/// process lifetime; dropping it releases the lock on Windows, macOS, and Linux.
pub fn acquire_process_lock(app_data_dir: &Path) -> io::Result<File> {
    std::fs::create_dir_all(app_data_dir)?;
    let path = app_data_dir.join(PROCESS_LOCK_FILE);
    let file = OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .open(path)?;
    file.try_lock_exclusive()?;
    Ok(file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn process_lock_is_exclusive_and_released_with_its_file() {
        let directory =
            std::env::temp_dir().join(format!("clonebench-process-lock-{}", uuid::Uuid::new_v4()));

        let first = acquire_process_lock(&directory).expect("first process lock");
        assert!(
            acquire_process_lock(&directory).is_err(),
            "a second process must not acquire the active app-data lock"
        );

        drop(first);
        let reacquired =
            acquire_process_lock(&directory).expect("lock is released when owner drops");
        drop(reacquired);
        std::fs::remove_dir_all(directory).expect("remove process-lock fixture");
    }
}
