import React from 'react';
import { Img, staticFile } from 'remotion';
import { theme } from '../theme';
import { FONT_BODY } from '../fonts';

export const BrowserMockup = ({
  src,
  title = 'app.bharatenterprise.com',
  width = '100%',
  height = '100%',
  scale = 1,
  translateY = 0,
  translateX = 0,
  glow = theme.colors.shadowMockup,
  style = {},
  children,
}) => {
  return (
    <div
      style={{
        width,
        height,
        backgroundColor: '#0f172a',
        borderRadius: 16,
        border: '1px solid rgba(255, 255, 255, 0.15)',
        boxShadow: glow,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        ...style,
      }}
    >
      {/* Sleek macOS Dark Chrome Header */}
      <div
        style={{
          height: 42,
          backgroundColor: '#1e293b',
          borderBottom: '1px solid rgba(255, 255, 255, 0.12)',
          display: 'flex',
          alignItems: 'center',
          padding: '0 16px',
          justifyContent: 'space-between',
          flexShrink: 0,
          zIndex: 10,
        }}
      >
        {/* Traffic Light Dots */}
        <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
          <div
            style={{
              width: 11,
              height: 11,
              borderRadius: '50%',
              backgroundColor: '#ef4444',
            }}
          />
          <div
            style={{
              width: 11,
              height: 11,
              borderRadius: '50%',
              backgroundColor: '#f59e0b',
            }}
          />
          <div
            style={{
              width: 11,
              height: 11,
              borderRadius: '50%',
              backgroundColor: '#10b981',
            }}
          />
        </div>

        {/* Address Pill */}
        <div
          style={{
            backgroundColor: '#0f172a',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: 7,
            padding: '4px 16px',
            fontSize: 12.5,
            fontFamily: FONT_BODY,
            color: '#cbd5e1',
            letterSpacing: '0.01em',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.3)',
          }}
        >
          {/* SSL Lock in India Emerald */}
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke={theme.colors.indiaGreen}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <span style={{ fontWeight: 500 }}>{title}</span>
        </div>

        {/* Right Action Icons Placeholder */}
        <div style={{ display: 'flex', gap: 6, opacity: 0.5 }}>
          <div
            style={{
              width: 14,
              height: 14,
              borderRadius: 3,
              border: '1px solid rgba(255, 255, 255, 0.3)',
            }}
          />
        </div>
      </div>

      {/* Viewport Content */}
      <div
        style={{
          flex: 1,
          position: 'relative',
          overflow: 'hidden',
          backgroundColor: '#0f172a',
        }}
      >
        {src ? (
          <div
            style={{
              width: '100%',
              height: '100%',
              transform: `scale(${scale}) translate3d(${translateX}px, ${translateY}px, 0)`,
              transformOrigin: 'top center',
              transition: 'none',
            }}
          >
            <Img
              src={staticFile(src)}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                objectPosition: 'top center',
                display: 'block',
                backgroundColor: '#0b0f19',
              }}
            />
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
};
