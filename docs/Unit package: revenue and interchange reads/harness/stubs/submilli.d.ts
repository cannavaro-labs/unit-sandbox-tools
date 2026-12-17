// Type stubs for the submilli:* modules (there is no submilli CLI outside the real runtime).
declare module "submilli:http" {
    export interface Response { ok: boolean; status: number; statusText: string; body: string; }
    export function get(url: string, headers?: Map<string, string>): Response;
    export function post(url: string, body?: string, headers?: Map<string, string>): Response;
    export function put(url: string, body?: string, headers?: Map<string, string>): Response;
    export function patch(url: string, body?: string, headers?: Map<string, string>): Response;
}
declare module "submilli:secrets" {
    const secrets: { get(name: string): string | undefined };
    export default secrets;
}
declare module "submilli:security" {
    export function check(name: string, facts: { [key: string]: string | number | boolean }): void;
}
declare module "submilli:url" {
    export function encodeQuery(query: Map<string, string>): string;
}
declare module "submilli:test" {
    export function label(text: string): void;
    export function expectException(fn: () => void, type?: string): Error;
}
declare function assert(condition: boolean, message?: string): void;
declare const Temporal: { Now: { plainDateISO(zone: string): { toString(): string } } };
