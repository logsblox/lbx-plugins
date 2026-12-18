export const ENVIRONMENT_INDEX_ATTRIBUTE = "environment.index";
const WIRE_VARINT = 0;
const WIRE_FIXED64 = 1;
const WIRE_LEN = 2;
const WIRE_FIXED32 = 5;
function concatBytes(chunks) {
    const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
    }
    return out;
}
function encodeVarint(value) {
    if (!Number.isInteger(value) || value < 0) {
        throw new Error("protobuf varint must be a non-negative integer");
    }
    const bytes = [];
    let remaining = value;
    while (remaining > 0x7f) {
        bytes.push((remaining & 0x7f) | 0x80);
        remaining = Math.floor(remaining / 128);
    }
    bytes.push(remaining);
    return Uint8Array.from(bytes);
}
function decodeVarint(buf, offset) {
    let value = 0;
    let shift = 0;
    let cursor = offset;
    while (cursor < buf.length) {
        const byte = buf[cursor];
        cursor += 1;
        value += (byte & 0x7f) * 2 ** shift;
        if ((byte & 0x80) === 0) {
            return { value, next: cursor };
        }
        shift += 7;
        if (shift > 35) {
            throw new Error("protobuf varint is too long");
        }
    }
    throw new Error("truncated protobuf varint");
}
function encodeKey(field, wire) {
    return encodeVarint((field << 3) | wire);
}
function encodeLenField(field, payload) {
    return concatBytes([encodeKey(field, WIRE_LEN), encodeVarint(payload.length), payload]);
}
function encodeStringField(field, value) {
    return encodeLenField(field, new TextEncoder().encode(value));
}
function parseFields(buf) {
    const fields = [];
    let offset = 0;
    while (offset < buf.length) {
        const key = decodeVarint(buf, offset);
        offset = key.next;
        const field = key.value >>> 3;
        const wire = key.value & 7;
        if (field === 0) {
            throw new Error("protobuf field number 0 is invalid");
        }
        if (wire === WIRE_VARINT) {
            const decoded = decodeVarint(buf, offset);
            fields.push({ field, wire, bytes: buf.subarray(offset, decoded.next) });
            offset = decoded.next;
            continue;
        }
        if (wire === WIRE_FIXED64) {
            if (offset + 8 > buf.length) {
                throw new Error("truncated protobuf fixed64");
            }
            fields.push({ field, wire, bytes: buf.subarray(offset, offset + 8) });
            offset += 8;
            continue;
        }
        if (wire === WIRE_LEN) {
            const len = decodeVarint(buf, offset);
            offset = len.next;
            if (offset + len.value > buf.length) {
                throw new Error("truncated protobuf length-delimited field");
            }
            fields.push({ field, wire, bytes: buf.subarray(offset, offset + len.value) });
            offset += len.value;
            continue;
        }
        if (wire === WIRE_FIXED32) {
            if (offset + 4 > buf.length) {
                throw new Error("truncated protobuf fixed32");
            }
            fields.push({ field, wire, bytes: buf.subarray(offset, offset + 4) });
            offset += 4;
            continue;
        }
        throw new Error(`unsupported protobuf wire type ${wire}`);
    }
    return fields;
}
function encodeField(field) {
    if (field.wire === WIRE_LEN) {
        return encodeLenField(field.field, field.bytes);
    }
    return concatBytes([encodeKey(field.field, field.wire), field.bytes]);
}
function encodeFields(fields) {
    return concatBytes(fields.map(encodeField));
}
function readStringField(fields, fieldNumber) {
    const match = fields.find((field) => field.field === fieldNumber && field.wire === WIRE_LEN);
    return match ? new TextDecoder().decode(match.bytes) : undefined;
}
function encodeStringAttribute(key, value) {
    const anyValue = encodeStringField(1, value);
    return concatBytes([encodeStringField(1, key), encodeLenField(2, anyValue)]);
}
function upsertResourceAttribute(resourceBytes, key, value) {
    const fields = parseFields(resourceBytes);
    const kept = fields.filter((field) => {
        if (field.field !== 1 || field.wire !== WIRE_LEN) {
            return true;
        }
        return readStringField(parseFields(field.bytes), 1) !== key;
    });
    kept.push({
        field: 1,
        wire: WIRE_LEN,
        bytes: encodeStringAttribute(key, value),
    });
    return encodeFields(kept);
}
function upsertResourceLogsAttribute(resourceLogsBytes, key, value) {
    const fields = parseFields(resourceLogsBytes);
    const resource = fields.find((field) => field.field === 1 && field.wire === WIRE_LEN);
    const nextResource = upsertResourceAttribute(resource?.bytes ?? new Uint8Array(), key, value);
    const rewritten = [];
    let wroteResource = false;
    for (const field of fields) {
        if (field.field === 1 && field.wire === WIRE_LEN) {
            if (!wroteResource) {
                rewritten.push({ field: 1, wire: WIRE_LEN, bytes: nextResource });
                wroteResource = true;
            }
            continue;
        }
        rewritten.push(field);
    }
    if (!wroteResource) {
        rewritten.unshift({ field: 1, wire: WIRE_LEN, bytes: nextResource });
    }
    return encodeFields(rewritten);
}
export function injectEnvironmentIndex(payload, environment) {
    const index = environment.trim();
    if (!index) {
        return payload;
    }
    const fields = parseFields(payload);
    const rewritten = fields.map((field) => {
        if (field.field !== 1 || field.wire !== WIRE_LEN) {
            return field;
        }
        return {
            ...field,
            bytes: upsertResourceLogsAttribute(field.bytes, ENVIRONMENT_INDEX_ATTRIBUTE, index),
        };
    });
    return encodeFields(rewritten);
}
export function readResourceStringAttribute(payload, key) {
    const requestFields = parseFields(payload);
    for (const resourceLogs of requestFields) {
        if (resourceLogs.field !== 1 || resourceLogs.wire !== WIRE_LEN) {
            continue;
        }
        const resourceLogsFields = parseFields(resourceLogs.bytes);
        const resource = resourceLogsFields.find((field) => field.field === 1 && field.wire === WIRE_LEN);
        if (!resource) {
            continue;
        }
        for (const attribute of parseFields(resource.bytes)) {
            if (attribute.field !== 1 || attribute.wire !== WIRE_LEN) {
                continue;
            }
            const kv = parseFields(attribute.bytes);
            if (readStringField(kv, 1) !== key) {
                continue;
            }
            const value = kv.find((field) => field.field === 2 && field.wire === WIRE_LEN);
            if (!value) {
                continue;
            }
            return readStringField(parseFields(value.bytes), 1);
        }
    }
    return undefined;
}
