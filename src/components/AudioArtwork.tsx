import React, { useEffect, useState } from 'react';
import { Disc3, Music, Video } from 'lucide-react';

interface AudioArtworkProps {
  artworkUri?: string;
  title: string;
  sizeClass?: string;
  iconClass?: string;
  isCurrent?: boolean;
  isPlaying?: boolean;
  isVideoBackground?: boolean;
}

export const AudioArtwork: React.FC<AudioArtworkProps> = ({
  artworkUri,
  title,
  sizeClass = 'w-12 h-12 rounded-xl',
  iconClass = 'w-5 h-5',
  isCurrent = false,
  isPlaying = false,
  isVideoBackground = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [artworkUri]);

  const showArtwork = Boolean(artworkUri) && !imgFailed;

  return (
    <div
      className={`relative overflow-hidden shrink-0 flex items-center justify-center ${sizeClass} ${
        isCurrent
          ? 'bg-gradient-to-br from-[#10B981]/30 via-emerald-950/60 to-zinc-950 border border-[#10B981]/45 text-[#10B981]'
          : 'bg-gradient-to-br from-[#10B981]/15 via-emerald-950/35 to-zinc-900/90 border border-[#10B981]/25 text-[#10B981]'
      }`}
    >
      {showArtwork ? (
        <img
          src={artworkUri}
          alt={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : isVideoBackground ? (
        <Video className={iconClass} />
      ) : isCurrent ? (
        <Disc3
          className={`${iconClass} ${isPlaying ? 'animate-spin' : ''}`}
          style={{ animationDuration: '6s' }}
        />
      ) : (
        <Music className={iconClass} />
      )}

      {/* Subtle animated emerald equalizer overlay while actively playing */}
      {isCurrent && isPlaying && (
        <div
          aria-hidden="true"
          data-testid="playing-eq-bars"
          className="absolute inset-0 bg-black/40 flex items-end justify-center gap-[3px] pb-2"
        >
          <span className="w-[3px] h-3.5 rounded-full bg-[#10B981] animate-eq-bar-1" />
          <span className="w-[3px] h-4 rounded-full bg-[#10B981] animate-eq-bar-2" />
          <span className="w-[3px] h-3 rounded-full bg-[#10B981] animate-eq-bar-3" />
        </div>
      )}
    </div>
  );
};
