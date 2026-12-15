const DEFAULT_KEY1 = 'RDpbLfCPsJZ7fiv';
const DEFAULT_KEY2 =
  'yLwVl0zKqws7LgKPRQ84Mdt708T1qQ3Ha7xv3H7NyU84p21BriUWBU43odz3iP4rBL3cD02KZciXTysVXiV8ngg6vL48rPJyAUw0HurW20xqxv9aYb4M9wK1Ae0wlro510qXeU07kV57fQMc8L6aLgMLwygtc0F10a0Dg70TOoouyFhdysuRMO51yY5ZlOZZLEal1h0t9YQW0Ko7oBwmCAHoic4HYbUyVeU3sfQ1xtXcPcf1aT303wAQhv66qzW';

/**
 * Implements the Mercusys / TP-Link char-substitution XOR cipher observed in tpEncrypt.new.js
 * on the MW301R v3.0 web interface.
 */
export function tpEncrypt(
  input: string,
  key1 = DEFAULT_KEY1,
  key2 = DEFAULT_KEY2
): string {
  const maxLen = Math.max(input.length, key1.length);
  const dictLen = key2.length;
  let result = '';

  for (let idx = 0; idx < maxLen; idx++) {
    const c1 = idx < input.length ? input.charCodeAt(idx) : 187;
    const c2 = idx < key1.length ? key1.charCodeAt(idx) : 187;
    result += key2.charAt((c1 ^ c2) % dictLen);
  }

  return result;
}

/**
 * Derives the MW301R session `id` parameter from the plaintext password and dynamic
 * 401 challenge tuple (`key1`, `key2`).
 */
export function deriveMw301rSessionId(
  password: string,
  challengeKey1: string,
  challengeKey2: string
): string {
  const encryptedPassword = tpEncrypt(password);
  return tpEncrypt(challengeKey1, encryptedPassword, challengeKey2);
}
