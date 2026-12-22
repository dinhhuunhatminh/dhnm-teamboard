// Độ dài chuỗi tính theo Unicode code point (một emoji = 1) để khớp char_length của PostgreSQL.
// .length của JavaScript đếm theo đơn vị UTF-16 nên emoji bị tính 2 và lệch với database.
export const codePoints = (value: string): number => [...value].length
