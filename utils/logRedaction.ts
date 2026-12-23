const credential =
  /(password|username|token|authorization|api[-_]?key|cookie|secret)\b/;

function isSafeWord(word: string, index: number, words: string[]) {
  if (credential.test(word.replace("hascookie=", ""))) return false;
  if (word === "basic" || word === "bearer") {
    const next = words[index + 1];
    return next === "auth" || next?.includes('="');
  }
  if (word.endsWith("=basic") || word.endsWith("=bearer"))
    return word.startsWith("requestedauth=");
  return true;
}

export function redactLogMessage(message: string) {
  const words = message.toLowerCase().split(/[\s,()]+/);
  return words.every(isSafeWord) ? message : undefined;
}
