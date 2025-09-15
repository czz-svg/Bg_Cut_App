import { useEffect, useRef, useState } from "react";
import { SelfieSegmentation } from "@mediapipe/selfie_segmentation";

export default function BgRemover() {
  const [origUrl, setOrigUrl] = useState(null);
  const [resultUrl, setResultUrl] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [threshold, setThreshold] = useState(0.7); // 0..1
  const [fill, setFill] = useState("transparent"); // "transparent" | any css color

  const imgRef = useRef(null);
  const outCanvasRef = useRef(null);
  const maskCanvasRef = useRef(null);
  const segRef = useRef(null);

  // khởi tạo mediapipe
  useEffect(() => {
    const seg = new SelfieSegmentation({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/${file}`,
    });
    // modelSelection: 0 (general), 1 (landscape) → 1 cho chất lượng cao hơn
    seg.setOptions({ modelSelection: 1, selfieMode: false });
    segRef.current = seg;
    return () => segRef.current && segRef.current.close && segRef.current.close();
  }, []);

  function handlePickFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    setOrigUrl(url);
    setResultUrl(null);
  }

  async function process() {
    if (!origUrl || !segRef.current) return;
    setProcessing(true);
    // đảm bảo ảnh đã load
    await new Promise((res) => {
      if (imgRef.current?.complete) return res();
      imgRef.current.onload = () => res();
      imgRef.current.onerror = () => res();
    });

    const img = imgRef.current;
    const w = img.naturalWidth;
    const h = img.naturalHeight;

    const out = outCanvasRef.current;
    out.width = w;
    out.height = h;
    const octx = out.getContext("2d");

    // chạy segmentation
    let segmentationMask;
    await new Promise((resolve, reject) => {
      segRef.current.onResults((results) => {
        segmentationMask = results.segmentationMask; // HTMLImageElement (grayscale mask)
        resolve();
      });
      segRef.current.send({ image: img }).catch(reject);
    });

    // threshold mask (biến soft mask -> binary theo slider)
    const mCanvas = maskCanvasRef.current;
    mCanvas.width = w;
    mCanvas.height = h;
    const mctx = mCanvas.getContext("2d");
    mctx.drawImage(segmentationMask, 0, 0, w, h);
    const mdata = mctx.getImageData(0, 0, w, h);
    const data = mdata.data;
    const t = threshold * 255;
    for (let i = 0; i < data.length; i += 4) {
      // mask là grayscale => R=G=B. Dùng R để ngưỡng hoá
      const v = data[i];
      const a = v >= t ? 255 : 0; // foreground giữ lại
      data[i] = 255;     // để tạo mask trắng/đen sắc nét
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = a;   // alpha
    }
    mctx.putImageData(mdata, 0, 0);

    // vẽ nền (transparent hoặc màu tùy chọn)
    octx.clearRect(0, 0, w, h);
    if (fill !== "transparent") {
      octx.fillStyle = fill;
      octx.fillRect(0, 0, w, h);
    }

    // vẽ ảnh gốc
    octx.drawImage(img, 0, 0, w, h);

    // dùng mask làm alpha: giữ phần foreground
    octx.globalCompositeOperation = "destination-in";
    octx.drawImage(mCanvas, 0, 0, w, h);
    octx.globalCompositeOperation = "source-over";

    setResultUrl(out.toDataURL("image/png"));
    setProcessing(false);
  }

  function download() {
    if (!resultUrl) return;
    const a = document.createElement("a");
    a.href = resultUrl;
    a.download = "bg-removed.png";
    a.click();
  }

  return (
    <div className="wrap">
      <h1>Image Background Remover </h1>

      <div className="controls">
        <input type="file" accept="image/*" onChange={handlePickFile} />
        <div className="row">
          <label>
            Threshold: {threshold.toFixed(2)}
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={threshold}
              onChange={(e) => setThreshold(parseFloat(e.target.value))}
            />
          </label>
          <label>
            Fill background:&nbsp;
            <select value={fill} onChange={(e) => setFill(e.target.value)}>
              <option value="transparent">Transparent (PNG)</option>
              <option value="#ffffff">White</option>
              <option value="#000000">Black</option>
              <option value="#00a693">#00A693</option>
              <option value="#ff0000">Red</option>
              <option value="#00ff00">Green</option>
              <option value="#0000ff">Blue</option>
            </select>
          </label>
          <button disabled={!origUrl || processing} onClick={process}>
            {processing ? "Processing…" : "Remove background"}
          </button>
          <button disabled={!resultUrl} onClick={download}>Download PNG</button>
        </div>
      </div>

      <div className="preview">
        <div className="col">
          <h3>Original</h3>
          {origUrl ? (
            <img ref={imgRef} src={origUrl} alt="orig" />
          ) : (
            <div className="ph">Upload an image</div>
          )}
        </div>
        <div className="col">
          <h3>Result</h3>
          <div className={fill === "transparent" ? "checker" : undefined}>
            <canvas ref={outCanvasRef} />
          </div>
        </div>
      </div>

      {/* canvas mask ẩn để xử lý */}
      <canvas ref={maskCanvasRef} style={{ display: "none" }} />
    </div>
  );
}
