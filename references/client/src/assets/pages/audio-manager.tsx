import { useState } from "react";
import AudioUpload from "../components/audio-upload";

export default function AudioManager() {
  const [uploadedAudios, setUploadedAudios] = useState<string[]>([]);

  const handleUploadSuccess = (url: string) => {
    setUploadedAudios((prev) => [url, ...prev]);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm border-b border-gray-200 px-8 py-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Audio Manager</h2>
            <p className="text-gray-600 mt-1">
              Upload and manage audio files for IELTS tests
            </p>
          </div>
        </div>
      </header>

      <div className="p-8 max-w-5xl mx-auto space-y-8">
        <AudioUpload onUploadSuccess={handleUploadSuccess} />

        {uploadedAudios.length > 0 && (
          <div className="bg-white rounded-lg border shadow-sm">
            <div className="flex flex-col space-y-1.5 p-6">
              <h3 className="text-2xl font-semibold leading-none tracking-tight flex items-center">
                <i className="fas fa-list text-blue-600 mr-3"></i>
                Recently Uploaded
              </h3>
            </div>
            <div className="p-6 pt-0">
              <div className="space-y-4">
                {uploadedAudios.map((url, index) => (
                  <div key={index} className="flex items-center justify-between p-4 bg-white border border-gray-200 rounded-lg shadow-sm">
                    <div className="flex-1 min-w-0 mr-4">
                      <p className="text-sm font-medium text-gray-900 truncate">{url}</p>
                      <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline">
                        Open in new tab
                      </a>
                    </div>
                    <audio controls src={url} className="h-10" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}