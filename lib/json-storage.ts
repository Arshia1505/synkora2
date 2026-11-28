export function serializeJson(value: unknown): string {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) {
        throw new TypeError("Value cannot be represented as JSON");
    }

    return serialized;
}

export function parseJson<T>(
    value: string | null | undefined,
    fallback: T,
    fieldName: string
): T {
    if (value == null) {
        return fallback;
    }

    try {
        return JSON.parse(value) as T;
    } catch {
        throw new Error(`Stored ${fieldName} is not valid JSON`);
    }
}
