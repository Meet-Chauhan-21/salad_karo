/**
 * Store opening hours (India time).
 * Hours are "HH:mm" strings. A closing time earlier than the opening time means the store
 * stays open past midnight (e.g. 18:00 → 02:00).
 */
const IST_OFFSET_MIN = 330;

const toMinutes = (hhmm) => {
    const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const nowMinutesIST = (date = new Date()) => {
    const mins = date.getUTCHours() * 60 + date.getUTCMinutes() + IST_OFFSET_MIN;
    return mins % (24 * 60);
};

const format12h = (hhmm) => {
    const mins = toMinutes(hhmm);
    if (mins === null) return hhmm || '';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

const isWithinHours = (open, close, date = new Date()) => {
    const o = toMinutes(open);
    const c = toMinutes(close);
    if (o === null || c === null || o === c) return true; // not configured / 24 hours
    const n = nowMinutesIST(date);
    return o < c ? n >= o && n < c : n >= o || n < c;
};

/**
 * Whether customers can order right now.
 *  - `isStoreOpen` is the owner's master switch
 *  - `enforceHours` closes the store automatically outside opening hours
 */
const storeStatus = (settings, date = new Date()) => {
    if (!settings.isStoreOpen) {
        return { isOpenNow: false, reason: 'manual', message: settings.closedMessage || 'We are closed right now.' };
    }
    if (settings.enforceHours && !isWithinHours(settings.openingTime, settings.closingTime, date)) {
        return {
            isOpenNow: false,
            reason: 'hours',
            message: `We're closed now. Order from ${format12h(settings.openingTime)} to ${format12h(settings.closingTime)}.`
        };
    }
    return { isOpenNow: true, reason: '', message: '' };
};

module.exports = { isWithinHours, storeStatus, format12h };
