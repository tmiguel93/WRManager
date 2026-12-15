declare module "fastnoise-lite" {
  export default class FastNoiseLite {
    constructor(seed?: number);
    static NoiseType: Record<"OpenSimplex2" | "OpenSimplex2S" | "Cellular" | "Perlin" | "ValueCubic" | "Value", string>;
    static FractalType: Record<"None" | "FBm" | "Ridged" | "PingPong" | "DomainWarpProgressive" | "DomainWarpIndependent", string>;
    static CellularDistanceFunction: Record<"Euclidean" | "EuclideanSq" | "Manhattan" | "Hybrid", string>;
    static CellularReturnType: Record<string, string>;
    SetSeed(seed: number): void;
    SetFrequency(f: number): void;
    SetNoiseType(t: string): void;
    SetFractalType(t: string): void;
    SetFractalOctaves(n: number): void;
    SetFractalLacunarity(n: number): void;
    SetFractalGain(n: number): void;
    SetCellularDistanceFunction(t: string): void;
    SetCellularReturnType(t: string): void;
    SetCellularJitter(j: number): void;
    GetNoise(x: number, y: number, z?: number): number;
  }
}
