import React, { useState } from "react";

interface ZoomableImageProps {
  src?: string;
  alt?: string;
  content?: string;
}

interface StyleProps {  
  zIndex?: number | 'auto';
  transform?: string;
  maxWidth?: string,
}

const ZoomableImage: React.FC<ZoomableImageProps> = ({ src, alt = 'Zoomable Image', content = '' }) => {
    const [isZoomed, setIsZoomed] = useState(false);

    const toggleZoom = () => {
        setIsZoomed(!isZoomed);
        // Scale options

    };
  const imageStyle: StyleProps = {
    maxWidth: '100%',
  }
    return (
        <div className="zoomable-image-container" style={{ position: 'relative', display: 'inline-block' }}>
            <div
                className={`zoomable-image ${isZoomed ? 'zoomed' : ''}`}
                style={{
                    cursor: 'pointer',
            transition: 'transform 0.5s ease',
                    display: 'inline-block', // Ensure it behaves like an inline element
            maxWidth: isZoomed ? 'none' : '100%', // Allow zooming past container
            transform: isZoomed ? 'scale(2)' : 'scale(1)',
            zIndex: isZoomed ? 9999999 : 'auto', // Bring to front when zoomed
                }}
                onClick={toggleZoom}
            >
                {src ? (
                    <img
                        src={src}
                        alt={alt}
                        style={imageStyle}                    />
                ) : (
                    <div dangerouslySetInnerHTML={{ __html: content }} />
                )}
            </div>
        </div>
    );
};

export default ZoomableImage;
