declare module "cfb" {
  export interface CFBEntry {
    name: string;
    type: number;
    content: Uint8Array | number[];
    size: number;
  }
  export interface CFBContainer {
    FullPaths: string[];
    FileIndex: CFBEntry[];
  }
  export function read(data: Uint8Array | number[] | string, options?: { type?: "base64" | "binary" | "buffer" | "array" | "file" }): CFBContainer;
  export function find(cfb: CFBContainer, path: string): CFBEntry | null;
}
