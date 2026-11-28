/** Title as a safe Windows file name: accents kept; if the system refuses them, plain letters (é → e). */
export const safeName = (t) => t.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120).replace(/[. ]+$/, '')
export const asciiName = (t) => safeName(t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, ''))
