// Como a página escreve números, datas e listas. Peças pequenas, usadas pela tela, pelo diagnóstico e pelo texto do WhatsApp.
export const numero = (n) => String(n).padStart(3, '0'); // número da leitura: 003

// 12.345 → "12,3" com casas = 1
export const num = (v, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
export const volts = (v) => `${num(v, 1)} V`;
export const comSinal = (v, casas = 0) => `${v > 0 ? '+' : ''}${num(v, casas).replace('-', '−')}`;

export function valor({ valor: v, un, casas = 0, sinal }) {
  const junto = un === '%' || un?.startsWith('°');
  return `${sinal && v > 0 ? '+' : ''}${num(v, casas)}${un ? `${junto ? '' : ' '}${un}` : ''}`;
}

export function dataHora(iso, fuso) {
  const op = { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: fuso };
  return new Intl.DateTimeFormat('pt-BR', op).format(new Date(iso)).replace(',', '');
}

// ['confirmada', 'pendente', 'permanente'] → "confirmada, pendente e permanente"
export const emFrase = (lista) => (lista.length > 1 ? `${lista.slice(0, -1).join(', ')} e ${lista.at(-1)}` : lista.join(''));

export const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;
export const maiuscula = (t) => t[0].toUpperCase() + t.slice(1);
export const minuscula = (t) => (/^[A-ZÀ-Ý]{2}|^[A-Z]\u2011/.test(t) ? t : t[0].toLowerCase() + t.slice(1)); // sigla fica como está: "EGR carbonizada"
