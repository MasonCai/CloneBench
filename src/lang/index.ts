import en_US from "./en-US";
import zh_CN from "./zh-CN";

const LangKey = "lang-storage-key";

export const langFormat = (
  key: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- interpolation values are mixed
  info?: { [x: string]: any } | undefined,
) => {
  const isCn = localStorage.getItem(LangKey) === "true";
  const langs = (isCn ? zh_CN : en_US) as { [k: string]: string };
  let initString = langs[key] || "Not has key";
  if (info) {
    const infoKeys = Object.keys(info);
    infoKeys.forEach((infoKey) => {
      const pattern = RegExp(`\{${infoKey}\}`);
      const value = info[infoKey];
      initString = initString?.replace(pattern, value);
    });
  }
  return initString;
};
