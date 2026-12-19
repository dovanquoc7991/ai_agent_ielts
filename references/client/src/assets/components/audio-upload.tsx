import { useState, useRef } from "react";
import { Upload, Music, Loader2, CheckCircle, XCircle } from "lucide-react";
import { api } from "../lib/api";

interface AudioUploadProps {
  onUploadSuccess?: (url: string, transcript?: string) => void;
  onUploadError?: (error: string) => void;
  currentUrl?: string;
  onUploadStart?: (currentUrl: string) => void;
  onRemoveCurrent?: (currentUrl: string) => void | Promise<void>;
}

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
const isSupportedMediaFile = (file: File) =>
  file.type.startsWith('audio/') || file.type === 'video/mp4';

const formatFileSize = (bytes: number) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

export default function AudioUpload({ 
  onUploadSuccess, 
  onUploadError,
  currentUrl = "",
  onUploadStart,
  onRemoveCurrent,
}: AudioUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [fileName, setFileName] = useState<string>('');
  const [progress, setProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFileName(selectedFile.name);
      await handleUpload(selectedFile);
    }
  };

  const handleUpload = async (file: File) => {
    if (file.size > MAX_FILE_SIZE) {
      setUploadStatus('error');
      const errorMessage = `File is too large. Max size is 50MB. (Selected: ${formatFileSize(file.size)})`;
      
      if (onUploadError) {
        onUploadError(errorMessage);
      }
      
      setTimeout(() => {
        setUploadStatus('idle');
        setFileName('');
        setProgress(0);
      }, 5000);
      return;
    }

    setIsUploading(true);
    setUploadStatus('idle');
    setProgress(0);
    onUploadStart?.(currentUrl);

    // Simulate progress for better UX
    const progressInterval = setInterval(() => {
      setProgress(prev => {
        if (prev >= 90) {
          clearInterval(progressInterval);
          return 90;
        }
        return prev + 10;
      });
    }, 200);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const data = await api.uploadAudio(formData);
      clearInterval(progressInterval);
      setProgress(100);
      
      const audioUrl = data.url;
      const transcript = data?.transcript?.script || data?.transcript_script || undefined;

      if (onUploadSuccess) {
        onUploadSuccess(audioUrl, transcript);
      }

      if (!transcript && data?.transcription_warning && onUploadError) {
        onUploadError(data.transcription_warning);
      }
      
      setUploadStatus('success');
      
      // Reset success state after 3 seconds
      setTimeout(() => {
        setUploadStatus('idle');
        setProgress(0);
      }, 3000);
      
    } catch (error) {
      clearInterval(progressInterval);
      setUploadStatus('error');
      console.error("Audio upload error:", error);
      
      let errorMessage = "Failed to upload audio file";

      const err = error as any;

      if (err?.response) {
        // Ưu tiên tin nhắn từ server
        errorMessage = err.response.data?.message || err.response.data?.error || (err.response.status === 413 ? "File too large (413)" : `Upload failed (${err.response.status})`);
      } else if (err instanceof Error) {
        errorMessage = err.message === "[object Object]" ? "An unexpected error occurred." : err.message;
      } else if (typeof err === "string") {
        errorMessage = err;
      }
      
      if (onUploadError) {
        onUploadError(errorMessage);
      }
      
      // Keep error state for 5 seconds
      setTimeout(() => {
        setUploadStatus('idle');
        setFileName('');
        setProgress(0);
      }, 5000);
      
    } finally {
      setIsUploading(false);
    }
  };

  const handleChooseFile = () => {
    fileInputRef.current?.click();
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (isSupportedMediaFile(file)) {
        setFileName(file.name);
        handleUpload(file);
      } else {
        if (onUploadError) {
          onUploadError('Please upload an audio or MP4 file only');
        }
      }
    }
  };

  const displayedAudioName =
    fileName ||
    (currentUrl ? currentUrl.split('/').pop() || 'Current audio' : '');

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h3 className="text-sm font-medium text-gray-900 mb-1">
          Upload Audio File
        </h3>
        <p className="text-sm text-gray-500">
          Supported formats: MP3, WAV, M4A, OGG, MP4
        </p>
      </div>

      {/* Upload Area */}
      <div 
        className="relative border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-blue-400 transition-colors cursor-pointer"
        onClick={handleChooseFile}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp3,.wav,.m4a,.ogg,.mp4,audio/*,video/mp4"
          onChange={handleFileChange}
          disabled={isUploading}
          className="hidden"
        />
        
        <div className="flex flex-col items-center justify-center space-y-3">
          {/* Icon */}
          <div className={`p-3 rounded-full ${isUploading ? 'bg-blue-100' : 'bg-gray-100'}`}>
            {isUploading ? (
              <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
            ) : uploadStatus === 'success' ? (
              <CheckCircle className="w-6 h-6 text-green-600" />
            ) : uploadStatus === 'error' ? (
              <XCircle className="w-6 h-6 text-red-600" />
            ) : (
              <Upload className="w-6 h-6 text-gray-400" />
            )}
          </div>

          {/* Text Content */}
          <div className="space-y-1">
            <p className="text-sm font-medium text-gray-900">
              {isUploading ? 'Uploading...' : 
               uploadStatus === 'success' ? 'Upload Successful!' :
               uploadStatus === 'error' ? 'Upload Failed' :
               'Choose a file or drag and drop'}
            </p>
            <p className="text-xs text-gray-500">
              {isUploading ? 'Please wait while we upload your file' :
               uploadStatus === 'success' ? 'Your audio file is ready to use' :
               uploadStatus === 'error' ? 'Please try again' :
               'MP3, WAV, M4A, OGG, MP4 up to 50MB'}
            </p>
          </div>

          {/* File Name Display */}
          {displayedAudioName && (
            <div className="mt-2 flex items-center justify-center space-x-2">
              <Music className="w-4 h-4 text-gray-400" />
              <span className="text-sm text-gray-700 truncate max-w-xs">
                {displayedAudioName}
              </span>
            </div>
          )}

          {/* Choose File Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleChooseFile();
            }}
            disabled={isUploading}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
              isUploading 
                ? 'bg-gray-100 text-gray-400 cursor-not-allowed' 
                : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
            }`}
          >
            Choose File
          </button>

          {/* Status Text */}
          <div className="text-xs text-gray-500">
            {!isUploading && !displayedAudioName && 'No file chosen'}
          </div>
        </div>

        {/* Progress Bar */}
        {isUploading && (
          <div className="absolute bottom-0 left-0 right-0">
            <div className="h-1 bg-gray-200">
              <div 
                className="h-full bg-blue-600 transition-all duration-300 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Status Messages */}
      {uploadStatus === 'success' && (
        <div className="flex items-center space-x-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>Audio file uploaded successfully and ready to use</span>
        </div>
      )}

      {uploadStatus === 'error' && (
        <div className="flex items-center space-x-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>Failed to upload audio file. Please try again.</span>
        </div>
      )}

      {/* Current / Selected Audio */}
      {(fileName || currentUrl) && !isUploading && uploadStatus === 'idle' && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Music className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="text-sm font-medium text-slate-700">
                  {fileName ? "Selected file" : "Current audio"}
                </span>
              </div>
              <p className="mt-1 truncate text-sm text-slate-600">
                {displayedAudioName}
              </p>
            </div>

            <button
              type="button"
              onClick={async () => {
                if (onRemoveCurrent && currentUrl) {
                  await onRemoveCurrent(currentUrl);
                }
                setFileName('');
                if (fileInputRef.current) {
                  fileInputRef.current.value = '';
                }
              }}
              className="shrink-0 rounded-md px-2 py-1 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 hover:text-red-700"
            >
              Remove
            </button>
          </div>

          {currentUrl && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <audio controls src={currentUrl} className="block h-10 w-full" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
