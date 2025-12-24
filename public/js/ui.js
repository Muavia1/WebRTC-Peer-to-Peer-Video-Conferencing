/**
 * UI Management - Handles video grid, participant display, and UI updates
 */

class UIManager {
    constructor() {
        this.videoGrid = null;
        this.participants = new Map(); // Map<socketId, {element, name, stream}>
        this.localParticipant = null;
    }

    /**
     * Initialize UI elements
     */
    initialize(videoGridId) {
        this.videoGrid = document.getElementById(videoGridId);
        if (!this.videoGrid) {
            console.error('Video grid element not found');
        }
    }

    /**
     * Add local video to grid
     */
    addLocalVideo(stream, displayName) {
        const videoContainer = this.createVideoContainer(displayName || 'You', true);
        const videoElement = videoContainer.querySelector('video');
        videoElement.srcObject = stream;
        videoElement.muted = true; // Mute local video to avoid feedback
        videoElement.autoplay = true;
        videoElement.playsInline = true;

        // Store reference to video element for easy updates
        videoContainer._videoElement = videoElement;

        this.localParticipant = {
            element: videoContainer,
            name: displayName || 'You',
            stream: stream,
            isLocal: true,
            videoElement: videoElement
        };

        this.updateVideoGrid();
    }

    /**
     * Update local video stream (for screen sharing)
     */
    updateLocalVideoStream(stream) {
        if (this.localParticipant && this.localParticipant.videoElement) {
            console.log('Updating local video stream in UI');
            this.localParticipant.videoElement.srcObject = stream;
            this.localParticipant.stream = stream;
        } else if (this.localParticipant && this.localParticipant.element) {
            const videoElement = this.localParticipant.element.querySelector('video');
            if (videoElement) {
                console.log('Updating local video stream in UI (found via querySelector)');
                videoElement.srcObject = stream;
                this.localParticipant.stream = stream;
            }
        } else {
            console.warn('Cannot update local video: localParticipant not found');
        }
    }

    /**
     * Add remote video to grid
     */
    addRemoteVideo(socketId, stream, displayName) {
        // Remove existing if present
        this.removeRemoteVideo(socketId);

        const videoContainer = this.createVideoContainer(displayName || 'Unknown', false);
        const videoElement = videoContainer.querySelector('video');
        videoElement.srcObject = stream;

        this.participants.set(socketId, {
            element: videoContainer,
            name: displayName || 'Unknown',
            stream: stream,
            isLocal: false
        });

        this.updateVideoGrid();
    }

    /**
     * Remove remote video from grid
     */
    removeRemoteVideo(socketId) {
        const participant = this.participants.get(socketId);
        if (participant) {
            // Stop stream tracks
            if (participant.stream) {
                participant.stream.getTracks().forEach(track => track.stop());
            }
            // Remove element
            if (participant.element && participant.element.parentNode) {
                participant.element.parentNode.removeChild(participant.element);
            }
            this.participants.delete(socketId);
            this.updateVideoGrid();
        }
    }

    /**
     * Create video container element
     */
    createVideoContainer(displayName, isLocal) {
        const container = document.createElement('div');
        container.className = 'video-container';
        container.dataset.socketId = isLocal ? 'local' : '';

        // Video element
        const video = document.createElement('video');
        video.autoplay = true;
        video.playsInline = true;
        video.className = 'w-full h-full';

        // Participant name overlay
        const nameOverlay = document.createElement('div');
        nameOverlay.className = 'participant-name';
        nameOverlay.textContent = displayName;

        // Connection status indicator
        const statusIndicator = document.createElement('div');
        statusIndicator.className = 'connection-status connecting';
        statusIndicator.title = 'Connecting...';

        container.appendChild(video);
        container.appendChild(nameOverlay);
        container.appendChild(statusIndicator);

        return container;
    }

    /**
     * Update video grid layout
     */
    updateVideoGrid() {
        if (!this.videoGrid) return;

        // Clear grid
        this.videoGrid.innerHTML = '';

        // Add local video first
        if (this.localParticipant) {
            this.videoGrid.appendChild(this.localParticipant.element);
        }

        // Add remote videos
        this.participants.forEach((participant, socketId) => {
            this.videoGrid.appendChild(participant.element);
        });

        // Update grid columns based on participant count
        const totalParticipants = (this.localParticipant ? 1 : 0) + this.participants.size;
        this.updateGridLayout(totalParticipants);
    }

    /**
     * Update grid layout based on participant count
     */
    updateGridLayout(count) {
        if (!this.videoGrid) return;

        // Remove existing grid classes
        this.videoGrid.className = 'video-grid';

        if (count === 1) {
            this.videoGrid.style.gridTemplateColumns = '1fr';
        } else if (count === 2) {
            this.videoGrid.style.gridTemplateColumns = 'repeat(2, 1fr)';
        } else if (count <= 4) {
            this.videoGrid.style.gridTemplateColumns = 'repeat(2, 1fr)';
        } else {
            this.videoGrid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(300px, 1fr))';
        }
    }

    /**
     * Update connection status for a participant
     */
    updateConnectionStatus(socketId, status) {
        let participant = null;
        
        if (socketId === 'local' || !socketId) {
            participant = this.localParticipant;
        } else {
            participant = this.participants.get(socketId);
        }

        if (participant && participant.element) {
            const statusIndicator = participant.element.querySelector('.connection-status');
            if (statusIndicator) {
                statusIndicator.className = `connection-status ${status}`;
                
                const statusText = {
                    'connected': 'Connected',
                    'connecting': 'Connecting...',
                    'disconnected': 'Disconnected'
                };
                statusIndicator.title = statusText[status] || status;
            }
        }
    }

    /**
     * Update participant name
     */
    updateParticipantName(socketId, displayName) {
        const participant = this.participants.get(socketId);
        if (participant) {
            participant.name = displayName;
            const nameOverlay = participant.element.querySelector('.participant-name');
            if (nameOverlay) {
                nameOverlay.textContent = displayName;
            }
        }
    }

    /**
     * Show screen share indicator
     */
    showScreenShareIndicator(socketId) {
        let participant = null;
        
        if (socketId === 'local' || !socketId) {
            participant = this.localParticipant;
        } else {
            participant = this.participants.get(socketId);
        }

        if (participant && participant.element) {
            let indicator = participant.element.querySelector('.screen-share-indicator');
            if (!indicator) {
                indicator = document.createElement('div');
                indicator.className = 'screen-share-indicator';
                indicator.textContent = 'Screen Sharing';
                participant.element.appendChild(indicator);
            }
        }
    }

    /**
     * Hide screen share indicator
     */
    hideScreenShareIndicator(socketId) {
        let participant = null;
        
        if (socketId === 'local' || !socketId) {
            participant = this.localParticipant;
        } else {
            participant = this.participants.get(socketId);
        }

        if (participant && participant.element) {
            const indicator = participant.element.querySelector('.screen-share-indicator');
            if (indicator) {
                indicator.remove();
            }
        }
    }

    /**
     * Show muted indicator
     */
    showMutedIndicator(socketId) {
        let participant = null;
        
        if (socketId === 'local' || !socketId) {
            participant = this.localParticipant;
        } else {
            participant = this.participants.get(socketId);
        }

        if (participant && participant.element) {
            let indicator = participant.element.querySelector('.muted-indicator');
            if (!indicator) {
                indicator = document.createElement('div');
                indicator.className = 'muted-indicator';
                indicator.textContent = '🔇 Muted';
                participant.element.appendChild(indicator);
            } else {
                // Update existing indicator if it says "Video Off"
                if (indicator.textContent.includes('Video Off')) {
                    indicator.textContent = '🔇 Muted';
                }
            }
        }
    }

    /**
     * Hide muted indicator
     */
    hideMutedIndicator(socketId) {
        let participant = null;
        
        if (socketId === 'local' || !socketId) {
            participant = this.localParticipant;
        } else {
            participant = this.participants.get(socketId);
        }

        if (participant && participant.element) {
            const indicator = participant.element.querySelector('.muted-indicator');
            if (indicator) {
                indicator.remove();
            }
        }
    }

    /**
     * Show video off indicator
     */
    showVideoOffIndicator(socketId) {
        let participant = null;
        
        if (socketId === 'local' || !socketId) {
            participant = this.localParticipant;
        } else {
            participant = this.participants.get(socketId);
        }

        if (participant && participant.element) {
            let indicator = participant.element.querySelector('.muted-indicator');
            if (!indicator) {
                indicator = document.createElement('div');
                indicator.className = 'muted-indicator';
                indicator.textContent = '📹 Video Off';
                participant.element.appendChild(indicator);
            } else {
                indicator.textContent = '📹 Video Off';
            }
        }
    }

    /**
     * Clear all participants
     */
    clear() {
        // Clear local
        if (this.localParticipant) {
            if (this.localParticipant.element && this.localParticipant.element.parentNode) {
                this.localParticipant.element.parentNode.removeChild(this.localParticipant.element);
            }
            this.localParticipant = null;
        }

        // Clear remote
        this.participants.forEach((participant, socketId) => {
            this.removeRemoteVideo(socketId);
        });

        if (this.videoGrid) {
            this.videoGrid.innerHTML = '';
        }
    }

    /**
     * Get participant count
     */
    getParticipantCount() {
        return (this.localParticipant ? 1 : 0) + this.participants.size;
    }
}

