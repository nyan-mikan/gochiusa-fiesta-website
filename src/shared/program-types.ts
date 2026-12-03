export const programTypes = ['翻唱','原创曲','宅舞','MMD','MAD或AMV','手书','配音或剧场','其他'];

export function typeKey(value: string) {
 return /^其他[：:]/.test(value) ? '其他' : value;
}

export function selectedTypes(primary: string | null, additional: string[] = []) {
 return primary ? [primary, ...additional] : [...additional];
}

export function formatTypes(primary: string | null, additional?: string[], other?: string) {
 return selectedTypes(primary, additional).map(type => type === '其他' && other ? '其他：' + other : type).join('、');
}

export function distinctTypes(primary: string | null, additional: string[] = []) {
 const keys = selectedTypes(primary, additional).map(typeKey);
 return new Set(keys).size === keys.length;
}
