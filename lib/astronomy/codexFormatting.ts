/**
 * Shared formatting utilities for the Space Codex encyclopedia (Desktop & Mobile).
 */

/**
 * Converts clean LaTeX math strings into crisp readable Unicode aerospace notation
 * while preserving the raw LaTeX for 1-click copy.
 */
export function formatReadableFormula(latex: string): string {
  return latex
    .replace(/\\text\{([^}]*)\}/g, "$1")
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1) / ($2)")
    .replace(/\\sqrt\{([^}]*)\}/g, "√($1)")
    .replace(/\\left\(/g, "(")
    .replace(/\\right\)/g, ")")
    .replace(/\\times/g, "×")
    .replace(/\\cdot/g, "·")
    .replace(/\\approx/g, "≈")
    .replace(/\\pm/g, "±")
    .replace(/\\le/g, "≤")
    .replace(/\\ge/g, "≥")
    .replace(/\\implies/g, "⇒")
    .replace(/\\quad/g, "  ")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\Lambda/g, "Λ")
    .replace(/\\Omega/g, "Ω")
    .replace(/\\pi/g, "π")
    .replace(/\\mu/g, "μ")
    .replace(/\\nu/g, "ν")
    .replace(/\\alpha/g, "α")
    .replace(/\\rho/g, "ρ")
    .replace(/\\hbar/g, "ℏ")
    .replace(/\\dot\{m\}/g, "ṁ")
    .replace(/\^\{([^}]*)\}/g, "^$1")
    .replace(/_\{([^}]*)\}/g, "_$1")
    .replace(/\\/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Formats a zero-based index into a 3-digit archival folio numeral (e.g. 0 -> "001").
 */
export function formatFolioNumber(indexZeroBased: number): string {
  return String(Math.max(1, indexZeroBased + 1)).padStart(3, "0");
}
