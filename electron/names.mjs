/** Title as a safe Windows file name: accents kept; if the system refuses them, plain letters (é → e). */
const UNSAFE_RE = new RegExp('[<>:"/\\\\|?*\\x00-\\x1f]', 'g')
export const safeName = (t) => t.replace(UNSAFE_RE, '').replace(/\s+/g, ' ').trim().slice(0, 120).replace(/[. ]+$/, '')
export const asciiName = (t) => safeName(t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, ''))
