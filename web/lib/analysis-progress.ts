export interface AnalysisProgressInput {
  text: string;
  elapsedSeconds: number;
  done: boolean;
}

export interface AnalysisProgress {
  stage: number;
  percent: number;
}

export interface AnalysisTokenUsageInput {
  text: string;
  toolResultChars: number;
  done: boolean;
}

export interface AnalysisTokenUsage {
  inputTokens: number;
  outputTokens: number;
  exact: boolean;
}

function estimateTokens(text: string): number {
  const nonAscii = (text.match(/[^\x00-\x7F]/g) || []).length;
  const ascii = text.length - nonAscii;
  return Math.max(0, Math.ceil(nonAscii / 1.5 + ascii / 4));
}

export function deriveAnalysisTokenUsage({
  text,
  toolResultChars,
  done,
}: AnalysisTokenUsageInput): AnalysisTokenUsage {
  const open = text.lastIndexOf("<ANALYSIS>");
  const close = text.lastIndexOf("</ANALYSIS>");
  const hasLiveResult = open >= 0 && (open > close || done);
  const inputText = hasLiveResult ? text.slice(0, open) : text;
  const outputText = hasLiveResult
    ? text.slice(open + "<ANALYSIS>".length)
    : "";
  let inputTokens = estimateTokens(inputText) + Math.ceil(toolResultChars / 4);
  let outputTokens = estimateTokens(outputText);

  const totalMatch = /tokens\s+used\s*([\d,]+)/i.exec(text);
  if (done && totalMatch) {
    const total = Number(totalMatch[1].replaceAll(",", ""));
    if (Number.isFinite(total) && total > 0) {
      const estimatedTotal = Math.max(1, inputTokens + outputTokens);
      outputTokens = Math.round((outputTokens / estimatedTotal) * total);
      inputTokens = total - outputTokens;
      return { inputTokens, outputTokens, exact: true };
    }
  }
  return { inputTokens, outputTokens, exact: false };
}

export function deriveAnalysisProgress({
  text,
  elapsedSeconds,
  done,
}: AnalysisProgressInput): AnalysisProgress {
  if (done) return { stage: 5, percent: 100 };

  const open = text.lastIndexOf("<ANALYSIS>");
  const close = text.lastIndexOf("</ANALYSIS>");
  if (open > close) {
    const current = text.slice(open + "<ANALYSIS>".length);
    if (/"directories"\s*:|"flows"\s*:/.test(current)) {
      return { stage: 4, percent: 78 };
    }
    if (/"concepts"\s*:/.test(current)) return { stage: 3, percent: 58 };
    if (/"domains"\s*:/.test(current)) return { stage: 2, percent: 38 };
    return { stage: 2, percent: 30 };
  }

  if (elapsedSeconds < 8) {
    return { stage: 1, percent: Math.max(4, Math.round(elapsedSeconds * 2)) };
  }
  if (elapsedSeconds < 35) {
    return { stage: 2, percent: Math.min(38, 20 + Math.round((elapsedSeconds - 8) / 2)) };
  }
  if (elapsedSeconds < 100) {
    return { stage: 3, percent: Math.min(60, 42 + Math.round((elapsedSeconds - 35) / 4)) };
  }
  if (elapsedSeconds < 210) {
    return { stage: 4, percent: Math.min(82, 64 + Math.round((elapsedSeconds - 100) / 7)) };
  }
  return { stage: 5, percent: Math.min(94, 86 + Math.round((elapsedSeconds - 210) / 30)) };
}
