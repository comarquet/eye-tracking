export function waitForImage(imgId: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const img = document.getElementById(imgId) as HTMLImageElement | null;
        if (!img) {
            reject(new Error(`Image avec id="${imgId}" introuvable`));
            return;
        }

        if (img.complete) {
            resolve();
            return;
        }

        img.addEventListener("load", () => resolve(), { once: true });
        img.addEventListener("error", () => reject(new Error("Erreur de chargement de l'image")), {
            once: true,
        });
    });
}

export function setupCanvas(imgId: string, canvasId: string): HTMLCanvasElement {
    const img = document.getElementById(imgId) as HTMLImageElement | null;
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;

    if (!img || !canvas) {
        throw new Error(`Impossible de trouver ${imgId} ou ${canvasId} dans le DOM`);
    }

    canvas.width = img.width;
    canvas.height = img.height;
    return canvas;
}