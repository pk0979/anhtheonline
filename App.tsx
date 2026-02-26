import React, { useRef, useState } from "react";
import { GoogleGenAI } from "@google/genai";

/**
 * APP ẢNH THẺ – NỀN XANH & NỀN TRẮNG
 * - Single file: React + Tailwind (không phụ thuộc UI lib ngoài)
 * - Tuỳ chọn: Giới tính, Màu nền, Kích thước (3x4/4x6, 5x5, 3.5x4.5)
 * - Trang phục (Áo trắng/Áo màu)
 * - Uses Gemini API (gemini-2.5-flash-image)
 * - Export PDF (A4 sheet) - Dynamic import to prevent crash
 */

type Gender = "female" | "male";
type Bg = "blue" | "white";
type Ratio = "3:4" | "1:1" | "3.5:4.5";
type Attire = "white" | "colorful";

// =================== Prompt builder ===================
function buildIDPrompt({ gender, bg, keepFace, ratio, attire }: { gender: Gender; bg: Bg; keepFace: boolean; ratio: Ratio; attire: Attire }) {
  // Fix "2 layers" issue: Emphasize "flat", "solid", "hex code" and forbid "studio corners/floor".
  const bgDescription =
    bg === "blue"
      ? "a solid, flat, azure blue background (Hex #0074D9). No gradients, no shadows, no studio backdrop texture."
      : "a solid, flat, pure white background (Hex #FFFFFF). No grey tones, no shadows, no corners, no floor lines. Completely uniform white.";

  // Attire logic
  const attireDescription = 
    attire === "white"
      ? "A clean, simple white collared shirt."
      : "A professional, colorful button-down shirt or blouse (e.g., pastel blue, pink, floral pattern, or solid bright color). NOT a white shirt. Ensure the clothing color contrasts well with the background.";

  // Updated Base: Explicitly mention ears and hair tucking here.
  const base =
    gender === "female"
      ? "A professional passport photo of a Vietnamese woman with natural black hair. The hair must be neatly tucked behind ears so BOTH EARS are clearly visible."
      : "A professional passport photo of a Vietnamese man with natural black hair. BOTH EARS must be clearly visible.";

  // Strong emphasis on preserving identity, hair color, AND HAIRSTYLE
  const keep = keepFace 
    ? "CRITICAL: Strictly preserve the original face, facial features, eyes, nose, mouth, skin texture. The hair color MUST REMAIN NATURAL BLACK. IT IS VITAL TO PRESERVE THE ORIGINAL HAIRSTYLE, HAIR LENGTH, AND TEXTURE. Do not change the haircut or hair volume. The identity must be identical. REQUIREMENT: Neatly tuck hair strands behind the ears to reveal them fully, but otherwise keep the hair exactly as in the reference image." 
    : "";
  
  let ratioText = "vertical 3:4";
  if (ratio === "1:1") ratioText = "square 1:1";
  if (ratio === "3.5:4.5") ratioText = "vertical 3.5:4.5 (approximately 7:9)";

  return (
    `Generate ${base} ${keep} ` +
    `Attire: ${attireDescription} ` +
    `Expression: Neutral, mouth closed, eyes open looking straight ahead. ` +
    `Lighting: Soft, even, shadowless face lighting. ` +
    `Background: Strictly ${bgDescription}. ` +
    `Composition: Standard passport composition showing full head and shoulders. Ensure both shoulders are visible in the frame (do not crop too tight). Center the face. Both ears must be clearly visible. ` +
    `Technical: High resolution, sharp focus, ${ratioText} aspect ratio. ` +
    `Negative prompt: hair covering ears, hidden ears, ears covered, one ear hidden, changed hairstyle, different haircut, different hair length, cropped shoulders, neck crop, brown hair, dyed hair, light hair, altered face, messy hair, shadows on wall, two-tone background, studio floor, furniture.`
  );
}

// =================== UI ===================
export default function App() {
  const [gender, setGender] = useState<Gender>("female");
  const [bg, setBg] = useState<Bg>("blue");
  const [ratio, setRatio] = useState<Ratio>("3:4");
  const [attire, setAttire] = useState<Attire>("white");
  const [keepFace, setKeepFace] = useState(true);

  const [fileBlob, setFileBlob] = useState<File | null>(null);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);

  const fileInput = useRef<HTMLInputElement | null>(null);

  const handleFile = (file: File) => {
    setFileBlob(file);
    const r = new FileReader();
    r.onload = () => setUploadPreview(String(r.result));
    r.readAsDataURL(file);
  };

  const handleGenerate = async () => {
    if (!fileBlob) return alert("Vui lòng tải ảnh gốc trước.");
    setErrorMsg(null);
    setResultUrl(null);
    setLoading(true);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const prompt = buildIDPrompt({ gender, bg, keepFace, ratio, attire });

      // Convert File to Base64 string (without prefix)
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          resolve(result.split(",")[1]);
        };
        reader.onerror = reject;
        reader.readAsDataURL(fileBlob);
      });

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-image",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: fileBlob.type,
                data: base64Data,
              },
            },
            {
              text: prompt,
            },
          ],
        },
        config: {
          imageConfig: {
            aspectRatio: ratio as any, // Cast to any because the SDK expects specific ratio strings, but 3.5:4.5 is a valid custom ratio for many GenAI tools
          },
        },
      });

      let found = false;
      if (response.candidates?.[0]?.content?.parts) {
        for (const part of response.candidates[0].content.parts) {
          if (part.inlineData) {
            const base64EncodeString = part.inlineData.data;
            setResultUrl(`data:image/png;base64,${base64EncodeString}`);
            found = true;
            break;
          }
        }
      }

      if (!found) {
        throw new Error("No image generated in response.");
      }

    } catch (e: any) {
      setErrorMsg(
        "Tạo ảnh thất bại. " +
          (e?.message ? `Chi tiết: ${e.message}` : JSON.stringify(e))
      );
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPNG = () => {
    if (!resultUrl) return;
    const a = document.createElement("a");
    a.href = resultUrl;
    a.download = `anh-the-${gender}-${bg}-${ratio.replace(':', 'x')}.png`;
    a.click();
  };

  const handleDownloadPDF = async () => {
    if (!resultUrl) return;
    setGeneratingPdf(true);

    try {
      const module = await import("jspdf");
      const jsPDF = module.default || module.jsPDF;
      if (!jsPDF) throw new Error("Could not load PDF library");

      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });

      const pageW = 210;
      const pageH = 297;
      let imgW = pageW;
      let imgH = pageW;

      if (ratio === "1:1") {
        imgH = pageW;
      } else if (ratio === "3:4") {
        imgH = pageW * (4/3);
      } else if (ratio === "3.5:4.5") {
        imgH = pageW * (4.5/3.5);
      }

      if (imgH > pageH) {
         imgH = pageH;
         if (ratio === "1:1") imgW = imgH;
         else if (ratio === "3:4") imgW = imgH * (3/4);
         else if (ratio === "3.5:4.5") imgW = imgH * (3.5/4.5);
      }

      const x = (pageW - imgW) / 2;
      const y = (pageH - imgH) / 2;

      doc.addImage(resultUrl, "PNG", x, y, imgW, imgH);
      doc.save(`anh-the-full-A4.pdf`);
    } catch (e: any) {
       console.error(e);
       alert("Lỗi tạo PDF: " + e.message);
    } finally {
       setGeneratingPdf(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-5xl mx-auto px-4">
        {/* Header */}
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-slate-800">📸 Ảnh Thẻ – Nền Xanh & Nền Trắng</h1>
          <p className="text-slate-600">Chuẩn hộ chiếu, visa 5x5, giữ nguyên nét mặt</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* LEFT */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5">
            <h2 className="text-sm font-semibold text-slate-700 mb-2">1) Tải ảnh gốc</h2>
            <div className="mx-auto w-[140px]">
              <div
                className="border-2 border-dashed rounded-xl p-2 text-center bg-slate-50 hover:bg-slate-100 cursor-pointer transition"
                onClick={() => fileInput.current?.click()}
              >
                {uploadPreview ? (
                  <img
                    src={uploadPreview}
                    alt="upload"
                    className="w-[140px] h-[186px] object-cover rounded-lg mx-auto"
                  />
                ) : (
                  <div className="w-[140px] h-[186px] flex items-center justify-center text-xs text-slate-500 text-center">
                    Chạm để tải ảnh<br/>PNG, JPG, WEBP
                  </div>
                )}
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
                />
              </div>
            </div>

            <h2 className="text-sm font-semibold text-slate-700 mt-6 mb-3">2) Tuỳ chọn</h2>
            <div className="space-y-4">
              
              <div className="grid grid-cols-1 gap-4">
                {/* Gender */}
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Giới tính</div>
                  <div className="flex gap-2">
                    <button
                      className={`flex-1 px-3 py-2 rounded-lg text-sm border font-medium transition ${
                        gender === "female"
                          ? "bg-rose-600 text-white border-rose-600"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-rose-50"
                      }`}
                      onClick={() => setGender("female")}
                    >
                      Nữ
                    </button>
                    <button
                      className={`flex-1 px-3 py-2 rounded-lg text-sm border font-medium transition ${
                        gender === "male"
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                      onClick={() => setGender("male")}
                    >
                      Nam
                    </button>
                  </div>
                </div>

                {/* Ratio / Size */}
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Kích thước</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className={`flex-1 min-w-[80px] px-2 py-2 rounded-lg text-sm border font-medium transition ${
                        ratio === "3:4"
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-indigo-50"
                      }`}
                      onClick={() => setRatio("3:4")}
                    >
                      3x4 / 4x6
                    </button>
                    <button
                      className={`flex-1 min-w-[80px] px-2 py-2 rounded-lg text-sm border font-medium transition ${
                        ratio === "3.5:4.5"
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-indigo-50"
                      }`}
                      onClick={() => setRatio("3.5:4.5")}
                    >
                      3.5x4.5 cm
                    </button>
                    <button
                      className={`flex-1 min-w-[80px] px-2 py-2 rounded-lg text-sm border font-medium transition ${
                        ratio === "1:1"
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-indigo-50"
                      }`}
                      onClick={() => setRatio("1:1")}
                    >
                      5x5 cm
                    </button>
                  </div>
                </div>
              </div>

              {/* Attire & Background */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                   <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Trang phục</div>
                   <div className="flex gap-2">
                    <button
                      className={`flex-1 px-2 py-2 rounded-lg text-sm border font-medium transition ${
                        attire === "white"
                          ? "bg-teal-600 text-white border-teal-600"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-teal-50"
                      }`}
                      onClick={() => setAttire("white")}
                    >
                      Áo trắng
                    </button>
                    <button
                      className={`flex-1 px-2 py-2 rounded-lg text-sm border font-medium transition ${
                        attire === "colorful"
                          ? "bg-teal-600 text-white border-teal-600"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-teal-50"
                      }`}
                      onClick={() => setAttire("colorful")}
                    >
                      Áo màu
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Màu nền</div>
                  <div className="flex gap-2">
                    <button
                      className={`flex-1 px-2 py-2 rounded-lg text-sm border font-medium transition ${
                        bg === "blue"
                          ? "bg-sky-600 text-white border-sky-600"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-sky-50"
                      }`}
                      onClick={() => setBg("blue")}
                    >
                      Nền xanh
                    </button>
                    <button
                      className={`flex-1 px-2 py-2 rounded-lg text-sm border font-medium transition ${
                        bg === "white"
                          ? "bg-white text-slate-900 border-slate-900"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                      onClick={() => setBg("white")}
                    >
                      Nền trắng
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Keep face */}
            <div className="mt-5 flex items-start gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
              <input
                id="keepFace"
                type="checkbox"
                className="mt-1 w-4 h-4 text-rose-600 rounded focus:ring-rose-500 border-gray-300"
                checked={keepFace}
                onChange={(e) => setKeepFace(e.target.checked)}
              />
              <label htmlFor="keepFace" className="text-sm text-slate-700 cursor-pointer select-none">
                <span className="font-semibold block text-slate-900">Giữ nguyên khuôn mặt (Face Consistency)</span>
                <span className="text-xs text-slate-500">Giữ nét mặt gốc, chỉ thay đổi trang phục và nền.</span>
              </label>
            </div>

            <div className="mt-6">
              <button
                onClick={handleGenerate}
                disabled={loading}
                className={`w-full px-4 py-3 rounded-xl text-white font-bold shadow-lg shadow-rose-200 transition transform active:scale-[0.98] ${
                  loading ? "bg-rose-300 cursor-not-allowed" : "bg-gradient-to-r from-rose-500 to-rose-600 hover:to-rose-700"
                }`}
              >
                {loading ? "Đang xử lý (10-15s)..." : "✨ TẠO ẢNH NGAY ✨"}
              </button>
            </div>

            {errorMsg && (
              <p className="mt-4 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-3 animate-in fade-in slide-in-from-top-2">
                {errorMsg}
              </p>
            )}
          </div>

          {/* RIGHT */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-slate-700 mb-2">Kết quả</h2>
            
            <div className="flex-1 flex flex-col items-center justify-center min-h-[400px] bg-slate-50 rounded-xl border border-slate-100 p-4">
               {/* Container with dynamic aspect ratio */}
               <div className={`relative w-full max-w-[320px] shadow-sm bg-white transition-all duration-300 ${ratio === "1:1" ? "aspect-square" : ratio === "3:4" ? "aspect-[3/4]" : "aspect-[3.5/4.5]"}`}>
                  {loading && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 z-10 backdrop-blur-sm">
                      <div className="w-10 h-10 border-4 border-rose-200 border-t-rose-600 rounded-full animate-spin mb-2"></div>
                      <span className="text-slate-500 text-sm font-medium animate-pulse">AI đang vẽ...</span>
                    </div>
                  )}

                  {resultUrl ? (
                    <img src={resultUrl} alt="result" className="w-full h-full object-cover" />
                  ) : (
                     !loading && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 border-2 border-dashed border-slate-200 m-2 rounded-lg">
                        <svg className="w-12 h-12 mb-2 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                        <span className="text-sm">Ảnh kết quả sẽ hiện ở đây</span>
                      </div>
                     )
                  )}
               </div>
            </div>

            <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
              <button
                onClick={handleDownloadPNG}
                disabled={!resultUrl}
                className={
                  "flex-1 px-4 py-2.5 rounded-xl font-semibold transition flex items-center justify-center gap-2 " +
                  (resultUrl
                    ? "bg-slate-900 text-white hover:bg-slate-800 shadow-lg shadow-slate-200"
                    : "bg-slate-100 text-slate-400 cursor-not-allowed")
                }
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                Tải ảnh PNG
              </button>

              <button
                onClick={handleDownloadPDF}
                disabled={!resultUrl || generatingPdf}
                className={
                  "flex-1 px-4 py-2.5 rounded-xl font-semibold transition flex items-center justify-center gap-2 " +
                  (resultUrl
                    ? "bg-orange-600 text-white hover:bg-orange-700 shadow-lg shadow-orange-200"
                    : "bg-slate-100 text-slate-400 cursor-not-allowed")
                }
              >
                {generatingPdf ? (
                   <span className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></span>
                ) : (
                   <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                )}
                {generatingPdf ? "Đang tạo..." : "Tải file in PDF"}
              </button>
            </div>

            <div className="mt-4 text-xs text-center text-slate-400">
              *PDF sẽ xuất 1 ảnh kích thước lớn trên khổ A4 (Full page).
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}