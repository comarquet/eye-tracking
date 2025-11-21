export type GazePoint = {
    x: number;
    y: number;
    t: number;
    weight?: number;
};

export type Fixation = {
    x: number;
    y: number;
    startTime: number;
    endTime: number;
    index: number;
};

export type Point = {
    x: number;
    y: number;
};

export type PolygonAOI = {
    id: string;
    vertices: Point[];
};