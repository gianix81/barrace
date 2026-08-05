/** Versione a file singolo (condivisa via WhatsApp, aperta da file://):
 *  nessun server disponibile → niente export video, niente proxy immagini. */
export const isStandalone = location.protocol === 'file:';
