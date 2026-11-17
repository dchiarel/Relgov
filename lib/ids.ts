const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Um id malformado na URL deve dar "não encontrado", não erro de banco. */
export const isUuid = (text: string) => UUID.test(text);
