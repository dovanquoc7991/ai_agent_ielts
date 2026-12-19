import { useEffect, useState, useRef } from "react";
import { Upload, Image as ImageIcon, Loader2, CheckCircle, XCircle, X } from "lucide-react";
import { api } from "../lib/api";

interface ImageUploadProps {
  onUploadSuccess?: (url: string) => void;
  onUploadError?: (error: string) => void;
  currentImageUrl?: string;
  title?: string;
  description?: string;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

const formatFileSize = (bytes: number) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

export default function ImageUpload({ 
  onUploadSuccess, 
  onUploadError,
  currentImageUrl,
  title = "Upload Background Image",
  description = "Supported formats: JPG, PNG, GIF, WEBP",
}: ImageUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [fileName, setFileName] = useState<string>('');
  const [previewUrl, setPreviewUrl] = useState<string>(currentImageUrl || '');
  const [progress, setProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPreviewUrl(currentImageUrl || '');
  }, [currentImageUrl]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFileName(selectedFile.name);
      // Tạo preview local ngay lập tức
      const objectUrl = URL.createObjectURL(selectedFile);
      setPreviewUrl(objectUrl);
      await handleUpload(selectedFile);
    }
  };

  const handleUpload = async (file: File) => {
    if (file.size > MAX_FILE_SIZE) {
      setUploadStatus('error');
      const errorMessage = `File is too large. Max size is 5MB. (Selected: ${formatFileSize(file.size)})`;
      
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

    // Giả lập progress bar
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
      // Lưu ý: Bạn cần đảm bảo api.uploadImage đã được định nghĩa trong file api.ts
      // Nếu chưa có, hãy thêm nó tương tự như uploadAudio
      const data = await api.uploadImage(formData);
      clearInterval(progressInterval);
      setProgress(100);
      
      const imageUrl = data.url;

      if (onUploadSuccess) {
        onUploadSuccess(imageUrl);
      }
      
      setUploadStatus('success');
      setPreviewUrl(imageUrl); // Cập nhật preview với URL từ server
      
      setTimeout(() => {
        setUploadStatus('idle');
        setProgress(0);
      }, 3000);
      
    } catch (error) {
      clearInterval(progressInterval);
      setUploadStatus('error');
      console.error("Image upload error:", error);
      
      let errorMessage = "Failed to upload image file";
      const err = error as any;

      if (err?.response) {
        errorMessage = err.response.data?.message || err.response.data?.error || (err.response.status === 413 ? "File too large (413)" : `Upload failed (${err.response.status})`);
      } else if (err instanceof Error) {
        errorMessage = err.message === "[object Object]" ? "An unexpected error occurred." : err.message;
      } else if (typeof err === "string") {
        errorMessage = err;
      }
      
      if (onUploadError) {
        onUploadError(errorMessage);
      }
      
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
      if (file.type.startsWith('image/')) {
        setFileName(file.name);
        const objectUrl = URL.createObjectURL(file);
        setPreviewUrl(objectUrl);
        handleUpload(file);
      } else {
        if (onUploadError) {
          onUploadError('Please upload an image file only');
        }
      }
    }
  };

  const handleRemoveImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPreviewUrl('');
    setFileName('');
    if (onUploadSuccess) onUploadSuccess('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h3 className="text-sm font-medium text-gray-900 mb-1">{title}</h3>
        <p className="text-sm text-gray-500">{description}</p>
      </div>

      {/* Upload Area */}
      <div 
        className="relative border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-blue-400 transition-colors cursor-pointer overflow-hidden group"
        onClick={handleChooseFile}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          disabled={isUploading}
          className="hidden"
        />
        
        {previewUrl ? (
           <div className="relative mb-4 flex min-h-[320px] max-h-[560px] w-full items-center justify-center overflow-hidden rounded-md bg-slate-50 p-3">
             <img src={previewUrl} alt="Preview" className="max-h-[520px] w-full object-contain rounded-md" />
             <div className="absolute inset-0 bg-black bg-opacity-40 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <p className="text-white font-medium mb-2">Click or Drop to Change</p>
                <button 
                  onClick={handleRemoveImage}
                  className="px-3 py-1 bg-red-600 text-white text-xs rounded hover:bg-red-700 transition-colors flex items-center"
                >
                  <X className="w-3 h-3 mr-1" /> Remove
                </button>
             </div>
           </div>
        ) : null}

        <div className={`flex flex-col items-center justify-center space-y-3 ${previewUrl ? 'hidden' : ''}`}>
          {/* Icon */}
          <div className={`p-3 rounded-full ${isUploading ? 'bg-blue-100' : 'bg-gray-100'}`}>
            {isUploading ? (
              <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
            ) : uploadStatus === 'success' ? (
              <CheckCircle className="w-6 h-6 text-green-600" />
            ) : uploadStatus === 'error' ? (
              <XCircle className="w-6 h-6 text-red-600" />
            ) : (
              <ImageIcon className="w-6 h-6 text-gray-400" />
            )}
          </div>

          {/* Text Content */}
          <div className="space-y-1">
            <p className="text-sm font-medium text-gray-900">
              {isUploading ? 'Uploading...' : 
               uploadStatus === 'success' ? 'Upload Successful!' :
               uploadStatus === 'error' ? 'Upload Failed' :
               'Choose an image or drag and drop'}
            </p>
            <p className="text-xs text-gray-500">
              {isUploading ? 'Please wait while we upload your file' :
               uploadStatus === 'success' ? 'Image ready' :
               uploadStatus === 'error' ? 'Please try again' :
               'JPG, PNG, GIF up to 5MB'}
            </p>
          </div>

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
        </div>

        {/* Progress Bar */}
        {isUploading && (
          <div className="absolute bottom-0 left-0 right-0">
            <div className="h-1 bg-gray-200">
              <div 
                className="h-full bg-blue-600 transition-all duration-300 ease-out"
                style={{ width: `%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Status Messages */}
      {uploadStatus === 'success' && !previewUrl && (
        <div className="flex items-center space-x-2 text-sm text-green-600 bg-green-50 p-3 rounded-md">
          <CheckCircle className="w-4 h-4" />
          <span>Image uploaded successfully</span>
        </div>
      )}

      {uploadStatus === 'error' && (
        <div className="flex items-center space-x-2 text-sm text-red-600 bg-red-50 p-3 rounded-md">
          <XCircle className="w-4 h-4" />
          <span>Failed to upload image. Please try again.</span>
        </div>
      )}
    </div>
  );
}
