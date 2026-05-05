/**
 * @file [parse-date.ts]
 * @description To get the corresponding date element from string.
 * @author Quest-Global
 */

export function parseDate(dateString: string): Date | null {
    if (!/^\d{8}$/.test(dateString)) return null;

    const year = Number(dateString.slice(0, 4));
    const month = Number(dateString.slice(4, 6)) - 1;
    const day = Number(dateString.slice(6, 8));

    const date = new Date(year, month, day);

    return isNaN(date.getTime()) ? null : date;
}
