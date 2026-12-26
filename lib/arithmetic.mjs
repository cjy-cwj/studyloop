// Exact, bounded, four-operation arithmetic. No evaluation of user code.
function fraction(top, bottom = 1n) {
  if (bottom === 0n) throw new Error('除数不能是 0');
  if (bottom < 0n) return fraction(-top, -bottom);
  let a = top < 0n ? -top : top, b = bottom;
  while (b) [a, b] = [b, a % b];
  return [top / a, bottom / a];
}

function displayNumber([top, bottom]) {
  if (bottom === 1n) return String(top);
  // A long or recurring decimal is clearer in reduced fraction form.
  const sign = top < 0n ? '-' : '';
  const n = top < 0n ? -top : top;
  let tail = n % bottom, after = '';
  while (tail && after.length < 12) {
    tail *= 10n;
    after += String(tail / bottom);
    tail %= bottom;
  }
  return tail ? top + '/' + bottom : sign + n / bottom + '.' + after;
}

export function calculate(input) {
  if (typeof input !== 'string' || input.length > 256) throw new Error('算式最多 256 个字符');
  const s = input.normalize('NFKC').trim()
    .replace(/^计算[：:]?\s*/u, '').replace(/\s*(?:[=]\s*)?[?]?\s*$/u, '')
    .replace(/[−–]/gu, '-').replace(/×/gu, '*').replace(/÷/gu, '/');
  if (!s.length || /[^0-9+\-*/().%\s]/u.test(s)) throw new Error('请用数字、四则运算、括号或百分号');
  const parts = s.match(/\d+(?:\.\d+)?|\.\d+|[^\s]/gu) || [];
  if (parts.length > 96) throw new Error('算式太长，请分段计算');
  const steps = [];
  let i = 0;
  function atom() {
    const token = parts[i++];
    let out;
    if (token === '+' || token === '-') {
      const [n, d] = atom();
      return [token === '-' ? -n : n, d];
    }
    if (token === '(') {
      out = expr(0);
      if (parts[i++] !== ')') throw new Error('括号不匹配');
    } else {
      if (!token || !/^(?:\d+\.)?\d+$|^\.\d+$/u.test(token)) throw new Error('缺少有效数字');
      const [whole, dec = ''] = token.split('.');
      if (whole.length + dec.length > 25) throw new Error('单个数字最多 25 位');
      out = fraction(BigInt(whole + dec), 10n ** BigInt(dec.length));
    }
    if (parts[i] === '%') {
      i++;
      const next = fraction(out[0], out[1] * 100n);
      steps.push(displayNumber(out) + '% = ' + displayNumber(next));
      out = next;
    }
    return out;
  }
  function expr(priority) {
    let left = atom();
    while (i < parts.length) {
      const op = parts[i];
      const strength = op === '+' || op === '-' ? 1 : op === '*' || op === '/' ? 2 : 0;
      if (strength <= priority) break;
      i++;
      const right = expr(strength);
      const [a, b] = left, [c, d] = right;
      const value = op === '+' ? fraction(a*d + b*c, b*d)
        : op === '-' ? fraction(a*d - b*c, b*d)
        : op === '*' ? fraction(a*c, b*d) : fraction(a*d, b*c);
      const operand = f => {
        const v = displayNumber(f);
        return v.startsWith('-') || v.includes('/') ? '(' + v + ')' : v;
      };
      const mark = op === '*' ? '×' : op === '/' ? '÷' : op;
      steps.push(operand(left) + ' ' + mark + ' ' + operand(right) + ' = ' + displayNumber(value));
      left = value;
    }
    return left;
  }
  const value = expr(0);
  if (i !== parts.length) throw new Error('运算符或小数点位置有误');
  return { value: displayNumber(value), steps };
}

export function numericAnswerMatches(expected, input) {
  // For a manual answer accept a number, a fraction or a percentage, not
  // a copy of the original expression.
  const normalized = String(input).normalize('NFKC').trim().replace(/−/gu, '-');
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:%|\s*\/\s*[+-]?\d+)?$/u.test(normalized)) return false;
  if (normalized === expected) return true;
  try { return calculate(normalized).value === expected; } catch { return false; }
}
