import fs from "fs";
import path from "path";
function replaceJsToJsx(directoryPath) {
  // 读取目录中的所有文件和子目录
  fs.readdir(directoryPath, (err, files) => {
    if (err) {
      console.error("Error reading directory:", err);
      return;
    }

    // 遍历目录中的所有文件和子目录
    files.forEach((file) => {
      const filePath = path.join(directoryPath, file);

      // 检查文件或目录是否存在
      fs.stat(filePath, (err, stats) => {
        if (err) {
          console.error("Error stating file or directory:", filePath, err);
          return;
        }

        if (stats.isFile() && path.extname(filePath) === ".js") {
          // 如果是文件且为.js文件，则重命名
          const newFilePath = filePath.replace(".js", ".jsx");
          fs.rename(filePath, newFilePath, (err) => {
            if (err) {
              console.error("Error renaming file:", filePath, err);
            } else {
              console.log("Renamed file:", filePath, "to", newFilePath);
            }
          });
        } else if (stats.isDirectory()) {
          // 如果是目录，则递归调用函数处理子目录
          replaceJsToJsx(filePath);
        }
      });
    });
  });
}

// 使用示例
replaceJsToJsx("src");
