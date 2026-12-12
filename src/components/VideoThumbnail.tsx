import React, { useEffect, useState } from 'react';
import { Film, Play } from 'lucide-react';
import { MediaItem } from '../types/media';
import { formatDuration } from '../utils/mediaLogic';
import {
  captureVideoThumbnail,
  getCachedVideoThumbnail,
} from '../utils/videoThumbnail';

interface VideoThumbnailProps {
  video: MediaItem;
}

export const VideoThumbnail: React.FC<VideoThumbnailProps> = ({ video }) => {
  const [thumbSrc, setThumbSrc] = useState<string | null>(() => {
    if (video.thumbnailUri) return video.thumbnailUri;
    const cached = getCachedVideoThumbnail(video.uri);
    return cached ?? null;
  });
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);

    if (video.thumbnailUri) {
      setThumbSrc(video.thumbnailUri);
      return;
    }

    const cached = getCachedVideoThumbnail(video.uri);
    if (cached !== undefined) {
      setThumbSrc(cached);
      return;
    }

    if (video.isStream || !video.uri) {
      setThumbSrc(null);
      return;
    }

    let cancelled = false;
    void captureVideoThumbnail(video.uri).then((captured) => {
      if (!cancelled) {
        setThumbSrc(captured);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [video.id, video.thumbnailUri, video.uri, video.isStream]);

  const showImage = Boolean(thumbSrc) && !imgError;

  return (
    <div
      data-testid={`video-thumb-${video.id}`}
      className={`relative w-28 h-16 rounded-xl overflow-hidden shrink-0 bg-gradient-to-br ${
        video.posterGradient || 'from-emerald-950 via-zinc-900 to-zinc-950'
      } border border-white/10 flex items-center justify-center`}
    >
      {showImage ? (
        <img
          src={thumbSrc!}
          alt={video.title}
          loading="lazy"
          onError={() => {
            setImgError(true);
            if (video.thumbnailUri && !video.isStream && video.uri) {
              void captureVideoThumbnail(video.uri).then((captured) => {
                if (captured) {
                  setImgError(false);
                  setThumbSrc(captured);
                }
              });
            }
          }}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
        />
      ) : (
        <Film className="w-5 h-5 text-[#10B981]/50" />
      )}

      <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
        <span className="w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center border border-white/20">
          <Play className="w-3 h-3 fill-white text-white" />
        </span>
      </div>

      <span className="absolute bottom-1 end-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono-num text-white">
        {formatDuration(video.durationMs)}
      </span>
    </div>
  );
};
