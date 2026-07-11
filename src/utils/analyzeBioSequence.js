const MAX_SEQUENCE_LENGTH = 1000000; // 1M 大小的序列

export default function analyzeBioSequence(sequence, typeOnly = false) {
  // 移除空白字符和换行符，转换为大写
  sequence = sequence.replace(/\s/g, "").toUpperCase();

  // 检查序列长度
  const length = sequence.length;
  if (length === 0) {
    return typeOnly ? "ERROR" : { type: "ERROR", message: "空序列" };
  }
  if (length > MAX_SEQUENCE_LENGTH) {
    return typeOnly
      ? "ERROR"
      : {
          type: "ERROR",
          message: `序列长度 ${length} 超过最大限制 ${MAX_SEQUENCE_LENGTH}`,
        };
  }

  // 使用 Uint32Array 来优化计数
  const counts = new Uint32Array(128);
  let dnaCount = 0,
    rnaCount = 0,
    proteinCount = 0,
    specialCount = 0;
  const specialCharList = [];
  // 使用 for 循环而不是 for...of，避免创建迭代器
  for (let i = 0; i < length; i++) {
    const char = sequence.charCodeAt(i);
    counts[char]++;

    switch (char) {
      case 65: // A
        dnaCount++;
        rnaCount++;
        break;
      case 84: // T
        dnaCount++;
        break;
      case 85: // U
        rnaCount++;
        break;
      case 67: // C
      case 71: // G
        dnaCount++;
        rnaCount++;
        break;
      case 78: // N
      case 82: // R
      case 89: // Y
      case 83: // S
      case 87: // W
      case 75: // K
      case 77: // M
      case 66: // B
      case 68: // D
      case 72: // H
      case 86: // V
        dnaCount++;
        rnaCount++;
        break;
      default:
        if (char >= 65 && char <= 90) {
          // A-Z
          proteinCount++;
        } else {
          specialCharList.push(sequence[i]);
          specialCount++;
        }
    }
  }

  // 改进的类型判断逻辑
  let type;
  if (counts[84] > 0 && counts[85] === 0) {
    // 有 T 没有 U
    type = "DNA";
  } else if (counts[85] > 0 && counts[84] === 0) {
    // 有 U 没有 T
    type = "RNA";
  } else if (counts[84] === 0 && counts[85] === 0 && dnaCount === length) {
    // 没有 T 和 U，但全是合法的 DNA/RNA 碱基
    type = "DNA/RNA";
  } else if (proteinCount === length) {
    type = "Protein";
  } else {
    type = "Unknown";
  }

  if (typeOnly) {
    return type;
  }

  // 准备详细结果
  const result = {
    type: type,
    length: length,
    composition: {
      A: counts[65],
      T: counts[84],
      C: counts[67],
      G: counts[71],
      U: counts[85],
    },
    details: {
      dnaCount,
      rnaCount,
      proteinCount,
      specialCount,
    },
  };

  if (type === "Unknown" || type === "DNA/RNA") {
    const specialChars = [...specialCharList];
    for (let i = 0; i < 128; i++) {
      if (
        counts[i] > 0 &&
        !"ATCGUNRYSWKMBDHV".includes(String.fromCharCode(i))
      ) {
        specialChars.push(String.fromCharCode(i));
        specialCount += counts[i];
      }
    }
    if (specialChars.length > 0) {
      result.specialChars = specialChars;
      result.details.specialCount = specialCount;
      result.message = `发现 ${specialCount} 个特殊字符: ${specialChars.join(
        ", ",
      )}`;
    }
    if (type === "DNA/RNA") {
      result.message =
        (result.message || "") +
        " 无法确定是 DNA 还是 RNA，因为序列中既不包含 T 也不包含 U。";
    }
  }

  return result;
}

// 测试函数
// function testSequence(sequence, typeOnly = false) {
//     console.log("测试序列:", sequence.length > 50 ? sequence.slice(0, 50) + "..." : sequence);
//     console.log("仅类型:", typeOnly);

//     const start = performance.now();
//     const result = analyzeBioSequence(sequence, typeOnly);
//     const end = performance.now();

//     console.log(`执行时间: ${end - start} 毫秒`);
//     console.log("分析结果:", JSON.stringify(result, null, 2));
//     console.log("----------------------------");
// }

// 测试用例
// console.log("开始测试...\n");

// testSequence("ATCGN");
// testSequence("AUCGN");
// testSequence("ACGN"); // 新增：不含 T 或 U 的序列
// testSequence("MKWVTFISLLLLFSSAYSRGVFRR");
// testSequence("ATCGUatcgu");
// testSequence("ATCX");
// testSequence("ATCGNRYSWKMBDHV");
// testSequence("A T C G\nA T C G");
// testSequence("A".repeat(1000000)); // 测试长序列
// testSequence("ATCG123XYZ"); // 测试包含特殊字符的序列

// // 测试仅返回类型的情况
// testSequence("ATCGN", true);
// testSequence("AUCGN", true);
// testSequence("ACGN", true); // 新增：不含 T 或 U 的序列
// testSequence("MKWVTFISLLLLFSSAYSRGVFRR", true);
// testSequence("ATCG123XYZ", true);

// console.log("测试完成。");
