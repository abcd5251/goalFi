import { X } from "lucide-react";
import { useScrollLock } from "@/hooks/useScrollLock";

interface VideoPlayerModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoUrl: string;
  embedUrl?: string;
  title?: string;
}

const VideoPlayerModal = ({ isOpen, onClose, videoUrl, embedUrl, title }: VideoPlayerModalProps) => {
  useScrollLock(isOpen);

  if (!isOpen) return null;

  const getEmbedUrl = () => {
    if (embedUrl) return embedUrl;
    const match = videoUrl.match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    if (match) return `https://www.youtube.com/embed/${match[1]}`;
    return videoUrl;
  };

  const src = (() => {
    const url = new URL(getEmbedUrl(), window.location.origin);
    url.searchParams.set("autoplay", "1");
    url.searchParams.set("rel", "0");
    url.searchParams.set("modestbranding", "1");
    return url.toString();
  })();

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center overscroll-contain touch-none" onClick={onClose}>
      <div className="absolute inset-0 bg-black/80 backdrop-blur-md" />
      <div
        className="relative w-full max-w-[430px] overflow-hidden rounded-[16px] border border-white/10 animate-scale-in"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "linear-gradient(180deg, #0A121D 0%, #060A14 100%)",
          boxShadow: "0 -10px 40px rgba(0,0,0,0.5)"
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/5">
          <h3 className="font-oxanium text-[14px] font-semibold text-white truncate max-w-[280px]">
            {title || "Highlights"}
          </h3>
          <button
            onClick={onClose}
            className="relative flex h-8 w-8 items-center justify-center rounded-full bg-white/5 hover:bg-white/10 transition-colors before:absolute before:-inset-1.5 before:content-['']"
          >
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        {/* YouTube Embed */}
        <div className="relative bg-black aspect-video">
          <iframe
            src={src}
            className="absolute inset-0 w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            title={title || "Video"}
          />
        </div>
      </div>
    </div>
  );
};

export default VideoPlayerModal;
