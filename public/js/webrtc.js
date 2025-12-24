/**
 * WebRTC Core - Handles peer-to-peer connections, media streams, and signaling
 */

class WebRTCManager {
    constructor(signalingClient) {
        this.signalingClient = signalingClient;
        this.localStream = null;
        this.screenStream = null;
        this.peerConnections = new Map(); // Map<socketId, RTCPeerConnection>
        this.remoteStreams = new Map(); // Map<socketId, MediaStream>
        this.isScreenSharing = false;
        this.localVideoElement = null;
        
        // STUN servers for NAT traversal
        this.iceServers = [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
        ];

        this.setupSignalingCallbacks();
    }

    /**
     * Setup signaling client callbacks
     */
    setupSignalingCallbacks() {
        this.signalingClient.on('ParticipantJoined', (data) => {
            this.handleParticipantJoined(data.socketId, data.displayName);
        });

        this.signalingClient.on('ParticipantLeft', (data) => {
            this.handleParticipantLeft(data.socketId);
        });

        this.signalingClient.on('Offer', (offer, fromSocketId) => {
            this.handleOffer(offer, fromSocketId);
        });

        this.signalingClient.on('Answer', (answer, fromSocketId) => {
            this.handleAnswer(answer, fromSocketId);
        });

        this.signalingClient.on('IceCandidate', (candidate, fromSocketId) => {
            this.handleIceCandidate(candidate, fromSocketId);
        });
    }

    /**
     * Initialize local media stream (camera and microphone)
     */
    async initializeLocalStream() {
        try {
            // Check for media device support
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw new Error('getUserMedia is not supported in this browser');
            }

            console.log('Requesting local media stream...');
            this.localStream = await navigator.mediaDevices.getUserMedia({
                video: {
                    width: { ideal: 1280 },
                    height: { ideal: 720 },
                    facingMode: 'user'
                },
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                }
            });

            console.log('Local stream obtained:', {
                id: this.localStream.id,
                audioTracks: this.localStream.getAudioTracks().length,
                videoTracks: this.localStream.getVideoTracks().length
            });

            // Display local video
            if (this.localVideoElement) {
                this.localVideoElement.srcObject = this.localStream;
                console.log('Local video element updated');
            }

            return this.localStream;
        } catch (error) {
            console.error('Error accessing media devices:', error);
            
            // Provide user-friendly error messages
            let errorMessage = 'Failed to access camera/microphone';
            if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
                errorMessage = 'Camera/microphone access denied. Please allow permissions and refresh.';
            } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
                errorMessage = 'No camera/microphone found. Please connect a device.';
            } else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
                errorMessage = 'Camera/microphone is being used by another application.';
            } else if (error.name === 'OverconstrainedError' || error.name === 'ConstraintNotSatisfiedError') {
                errorMessage = 'Camera/microphone constraints could not be satisfied.';
            } else {
                errorMessage = `Failed to access camera/microphone: ${error.message}`;
            }
            
            throw new Error(errorMessage);
        }
    }

    /**
     * Create a new RTCPeerConnection for a peer
     */
    createPeerConnection(socketId) {
        // Check if connection already exists
        if (this.peerConnections.has(socketId)) {
            console.warn(`Peer connection already exists for ${socketId}, reusing it`);
            return this.peerConnections.get(socketId);
        }
        
        console.log(`Creating new peer connection for ${socketId}`);
        const peerConnection = new RTCPeerConnection({
            iceServers: this.iceServers
        });

        // Add local stream tracks to peer connection
        if (this.localStream) {
            console.log(`Adding ${this.localStream.getTracks().length} tracks to peer connection for ${socketId}`);
            this.localStream.getTracks().forEach(track => {
                console.log(`Adding ${track.kind} track (${track.id}) to peer connection`);
                peerConnection.addTrack(track, this.localStream);
            });
        } else {
            console.warn(`No local stream available when creating peer connection for ${socketId}`);
        }

        // Handle ICE candidates
        peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                this.signalingClient.sendIceCandidate(event.candidate, socketId);
            }
        };

        // Handle remote stream
        peerConnection.ontrack = (event) => {
            console.log('Received remote stream from:', socketId);
            const remoteStream = event.streams[0];
            
            // Check if this is a new stream or an update to existing stream
            const existingStream = this.remoteStreams.get(socketId);
            if (existingStream && existingStream.id === remoteStream.id) {
                // Same stream, just new tracks added
                console.log('New tracks added to existing stream for:', socketId);
            } else {
                // New stream
                this.remoteStreams.set(socketId, remoteStream);
            }
            
            // Monitor track state changes for remote participants
            remoteStream.getTracks().forEach(track => {
                // Check if we're already monitoring this track
                if (!track._monitored) {
                    track._monitored = true;
                    this.monitorRemoteTrack(socketId, track);
                }
            });
            
            // Trigger event for UI update
            if (this.onRemoteStreamAdded) {
                this.onRemoteStreamAdded(socketId, remoteStream);
            }
        };

        // Handle connection state changes
        peerConnection.onconnectionstatechange = () => {
            console.log(`Connection state with ${socketId}:`, peerConnection.connectionState);
            if (this.onConnectionStateChange) {
                this.onConnectionStateChange(socketId, peerConnection.connectionState);
            }

            // Handle connection failures
            if (peerConnection.connectionState === 'failed') {
                console.warn(`Connection failed with ${socketId}, attempting to restart ICE`);
                try {
                    peerConnection.restartIce();
                } catch (error) {
                    console.error('Error restarting ICE:', error);
                }
            } else if (peerConnection.connectionState === 'disconnected') {
                // Connection lost, but may recover
                console.warn(`Connection disconnected with ${socketId}`);
            } else if (peerConnection.connectionState === 'closed') {
                // Connection closed, cleanup
                console.log(`Connection closed with ${socketId}`);
                this.cleanupPeer(socketId);
            }
        };

        // Handle ICE connection state changes
        peerConnection.oniceconnectionstatechange = () => {
            console.log(`ICE connection state with ${socketId}:`, peerConnection.iceConnectionState);
            if (this.onIceConnectionStateChange) {
                this.onIceConnectionStateChange(socketId, peerConnection.iceConnectionState);
            }
        };

        this.peerConnections.set(socketId, peerConnection);
        return peerConnection;
    }

    /**
     * Handle new participant joining
     */
    async handleParticipantJoined(socketId, displayName) {
        console.log(`=== Handling Participant Joined ===`);
        console.log(`Socket ID: ${socketId}, Display Name: ${displayName}`);
        console.log(`My socket ID: ${this.signalingClient.socketId}`);
        
        // Don't create connection to self
        if (socketId === this.signalingClient.socketId) {
            console.log('Skipping self connection');
            return;
        }
        
        // Check if connection already exists
        if (this.peerConnections.has(socketId)) {
            console.log(`Peer connection already exists for ${socketId}, skipping`);
            return;
        }
        
        // Wait for local stream to be ready
        if (!this.localStream) {
            console.warn('Local stream not ready, waiting 1 second...');
            setTimeout(() => {
                if (this.localStream) {
                    console.log('Local stream ready, retrying participant join');
                    this.handleParticipantJoined(socketId, displayName);
                } else {
                    console.error('Local stream still not ready after wait');
                }
            }, 1000);
            return;
        }
        
        // Create peer connection
        console.log(`Creating peer connection for ${socketId}`);
        const peerConnection = this.createPeerConnection(socketId);

        // Create and send offer
        try {
            console.log(`Creating offer for ${socketId}`);
            const offer = await peerConnection.createOffer({
                offerToReceiveAudio: true,
                offerToReceiveVideo: true
            });

            console.log(`Setting local description for ${socketId}`);
            await peerConnection.setLocalDescription(offer);
            
            console.log(`Sending offer to ${socketId}`);
            this.signalingClient.sendOffer(offer, socketId);
        } catch (error) {
            console.error(`Error creating/sending offer for ${socketId}:`, error);
            this.cleanupPeer(socketId);
        }
    }

    /**
     * Handle incoming offer
     */
    async handleOffer(offer, fromSocketId) {
        console.log(`=== Handling Offer ===`);
        console.log(`From socket ID: ${fromSocketId}`);
        console.log(`My socket ID: ${this.signalingClient.socketId}`);
        console.log(`Offer type: ${offer.type}`);

        // Don't handle offer from self
        if (fromSocketId === this.signalingClient.socketId) {
            console.log('Ignoring offer from self');
            return;
        }

        let peerConnection = this.peerConnections.get(fromSocketId);
        
        // Create peer connection if it doesn't exist
        if (!peerConnection) {
            console.log(`Creating new peer connection for incoming offer from ${fromSocketId}`);
            peerConnection = this.createPeerConnection(fromSocketId);
        } else {
            console.log(`Using existing peer connection for ${fromSocketId}`);
        }

        try {
            console.log(`Setting remote description for ${fromSocketId}`);
            await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
            
            // Create and send answer
            console.log(`Creating answer for ${fromSocketId}`);
            const answer = await peerConnection.createAnswer();
            console.log(`Setting local description for ${fromSocketId}`);
            await peerConnection.setLocalDescription(answer);
            console.log(`Sending answer to ${fromSocketId}`);
            this.signalingClient.sendAnswer(answer, fromSocketId);
        } catch (error) {
            console.error(`Error handling offer from ${fromSocketId}:`, error);
            this.cleanupPeer(fromSocketId);
        }
    }

    /**
     * Handle incoming answer
     */
    async handleAnswer(answer, fromSocketId) {
        console.log('Handling answer from:', fromSocketId);

        const peerConnection = this.peerConnections.get(fromSocketId);
        if (!peerConnection) {
            console.error('No peer connection found for:', fromSocketId);
            return;
        }

        try {
            await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
        } catch (error) {
            console.error('Error handling answer:', error);
            this.cleanupPeer(fromSocketId);
        }
    }

    /**
     * Handle ICE candidate
     */
    async handleIceCandidate(candidate, fromSocketId) {
        console.log('Handling ICE candidate from:', fromSocketId);

        const peerConnection = this.peerConnections.get(fromSocketId);
        if (!peerConnection) {
            console.error('No peer connection found for:', fromSocketId);
            return;
        }

        try {
            await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (error) {
            console.error('Error adding ICE candidate:', error);
        }
    }

    /**
     * Handle participant leaving
     */
    handleParticipantLeft(socketId) {
        console.log('Participant left:', socketId);
        this.cleanupPeer(socketId);
    }

    /**
     * Monitor remote track state changes
     */
    monitorRemoteTrack(socketId, track) {
        // Update UI when track is enabled/disabled
        const updateTrackState = () => {
            if (track.kind === 'audio') {
                if (track.enabled && track.readyState === 'live') {
                    if (this.onRemoteAudioStateChange) {
                        this.onRemoteAudioStateChange(socketId, true);
                    }
                } else {
                    if (this.onRemoteAudioStateChange) {
                        this.onRemoteAudioStateChange(socketId, false);
                    }
                }
            } else if (track.kind === 'video') {
                if (track.enabled && track.readyState === 'live') {
                    if (this.onRemoteVideoStateChange) {
                        this.onRemoteVideoStateChange(socketId, true);
                    }
                } else {
                    if (this.onRemoteVideoStateChange) {
                        this.onRemoteVideoStateChange(socketId, false);
                    }
                }
            }
        };

        // Initial state
        updateTrackState();

        // Listen for track state changes
        track.addEventListener('ended', () => {
            console.log(`Remote ${track.kind} track ended for ${socketId}`);
            updateTrackState();
        });

        track.addEventListener('mute', () => {
            console.log(`Remote ${track.kind} track muted for ${socketId}`);
            updateTrackState();
        });

        track.addEventListener('unmute', () => {
            console.log(`Remote ${track.kind} track unmuted for ${socketId}`);
            updateTrackState();
        });

        // Also check periodically (in case events don't fire)
        const stateCheckInterval = setInterval(() => {
            if (track.readyState === 'ended') {
                clearInterval(stateCheckInterval);
                return;
            }
            updateTrackState();
        }, 1000);
    }

    /**
     * Cleanup peer connection
     */
    cleanupPeer(socketId) {
        const peerConnection = this.peerConnections.get(socketId);
        if (peerConnection) {
            peerConnection.close();
            this.peerConnections.delete(socketId);
        }

        this.remoteStreams.delete(socketId);

        // Trigger event for UI update
        if (this.onRemoteStreamRemoved) {
            this.onRemoteStreamRemoved(socketId);
        }
    }

    /**
     * Toggle audio (mute/unmute)
     */
    toggleAudio() {
        if (!this.localStream) {
            console.error('Cannot toggle audio: localStream is null');
            return false;
        }

        console.log('=== Toggling Audio ===');
        console.log('Local stream ID:', this.localStream.id);
        const audioTracks = this.localStream.getAudioTracks();
        console.log('Audio tracks found:', audioTracks.length);
        
        if (audioTracks.length > 0) {
            const isEnabled = audioTracks[0].enabled;
            const newState = !isEnabled;
            console.log('Current audio state:', isEnabled, 'Changing to:', newState);
            
            audioTracks.forEach(track => {
                console.log('Setting audio track enabled to:', newState, 'Track ID:', track.id, 'Track state:', track.readyState);
                track.enabled = newState;
                
                // Verify the change
                console.log('Track enabled after change:', track.enabled);
            });
            
            // Also update in all peer connections
            this.peerConnections.forEach((peerConnection, socketId) => {
                const senders = peerConnection.getSenders();
                const audioSender = senders.find(s => s.track && s.track.kind === 'audio');
                if (audioSender && audioSender.track) {
                    console.log(`Updating audio track in peer connection ${socketId}`);
                    audioSender.track.enabled = newState;
                }
            });
            
            return newState;
        }
        console.warn('No audio tracks found in local stream');
        return false;
    }

    /**
     * Toggle video (on/off)
     */
    toggleVideo() {
        if (!this.localStream) {
            console.error('Cannot toggle video: localStream is null');
            return false;
        }

        console.log('Toggling video on LOCAL stream:', this.localStream.id);
        const videoTracks = this.localStream.getVideoTracks();
        console.log('Video tracks found:', videoTracks.length);
        
        if (videoTracks.length > 0) {
            const isEnabled = videoTracks[0].enabled;
            console.log('Current video state:', isEnabled, 'Changing to:', !isEnabled);
            videoTracks.forEach(track => {
                console.log('Setting video track enabled to:', !isEnabled, 'Track ID:', track.id);
                track.enabled = !isEnabled;
            });
            return !isEnabled;
        }
        console.warn('No video tracks found in local stream');
        return false;
    }

    /**
     * Start screen sharing
     */
    async startScreenShare() {
        try {
            // Check for display media support
            if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
                throw new Error('Screen sharing is not supported in this browser');
            }

            // Get screen stream
            this.screenStream = await navigator.mediaDevices.getDisplayMedia({
                video: {
                    cursor: 'always',
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                },
                audio: true
            });

            // Replace video track in all peer connections
            const videoTrack = this.screenStream.getVideoTracks()[0];
            
            if (!videoTrack) {
                throw new Error('No video track in screen share stream');
            }

            // Replace video track in all peer connections
            const replacePromises = [];
            this.peerConnections.forEach((peerConnection, socketId) => {
                const senders = peerConnection.getSenders();
                console.log(`Replacing video track for ${socketId}, found ${senders.length} senders`);
                
                const videoSender = senders.find(s => 
                    s.track && s.track.kind === 'video'
                );
                
                if (videoSender) {
                    console.log(`Replacing video track for ${socketId}`);
                    const promise = videoSender.replaceTrack(videoTrack).then(() => {
                        console.log(`Successfully replaced video track for ${socketId}`);
                    }).catch(error => {
                        console.error(`Error replacing track for ${socketId}:`, error);
                    });
                    replacePromises.push(promise);
                } else {
                    console.warn(`No video sender found for ${socketId}`);
                }
            });
            
            // Wait for all track replacements
            await Promise.all(replacePromises);
            console.log('All video tracks replaced for screen sharing');

            // Update local video element
            if (this.localVideoElement) {
                console.log('Updating local video element with screen stream');
                this.localVideoElement.srcObject = this.screenStream;
            } else {
                console.warn('Local video element not set, cannot display screen share');
            }

            // Also update the UI manager's local video if it exists
            if (this.onLocalStreamUpdated) {
                console.log('Notifying UI of screen share stream');
                this.onLocalStreamUpdated(this.screenStream);
            }

            this.isScreenSharing = true;
            console.log('Screen sharing started successfully');

            // Handle screen share end
            videoTrack.onended = () => {
                console.log('Screen share ended by user');
                this.stopScreenShare();
            };

            return true;
        } catch (error) {
            console.error('Error starting screen share:', error);
            
            // Provide user-friendly error messages
            let errorMessage = 'Failed to start screen sharing';
            if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
                errorMessage = 'Screen sharing permission denied. Please allow screen sharing.';
            } else if (error.name === 'NotFoundError') {
                errorMessage = 'No screen/window/tab available for sharing.';
            } else if (error.name === 'NotReadableError') {
                errorMessage = 'Screen sharing is not available.';
            } else {
                errorMessage = `Failed to start screen sharing: ${error.message}`;
            }
            
            throw new Error(errorMessage);
        }
    }

    /**
     * Stop screen sharing and return to camera
     */
    async stopScreenShare() {
        if (!this.isScreenSharing) return;

        try {
            // Stop screen stream
            if (this.screenStream) {
                this.screenStream.getTracks().forEach(track => track.stop());
                this.screenStream = null;
            }

            // Replace video track back to camera in all peer connections
            if (this.localStream) {
                const videoTrack = this.localStream.getVideoTracks()[0];
                
                if (!videoTrack) {
                    console.warn('No video track in local stream to restore');
                    return;
                }
                
                const replacePromises = [];
                this.peerConnections.forEach((peerConnection, socketId) => {
                    const senders = peerConnection.getSenders();
                    const videoSender = senders.find(s => 
                        s.track && s.track.kind === 'video'
                    );
                    if (videoSender) {
                        console.log(`Restoring camera track for ${socketId}`);
                        const promise = videoSender.replaceTrack(videoTrack).then(() => {
                            console.log(`Successfully restored camera track for ${socketId}`);
                        }).catch(error => {
                            console.error(`Error restoring track for ${socketId}:`, error);
                        });
                        replacePromises.push(promise);
                    }
                });
                
                await Promise.all(replacePromises);
                console.log('All video tracks restored to camera');

                // Update local video element
                if (this.localVideoElement) {
                    console.log('Restoring local video element with camera stream');
                    this.localVideoElement.srcObject = this.localStream;
                }

                // Notify UI of stream change
                if (this.onLocalStreamUpdated) {
                    console.log('Notifying UI of camera stream restoration');
                    this.onLocalStreamUpdated(this.localStream);
                }
            }

            this.isScreenSharing = false;
            console.log('Screen sharing stopped');
        } catch (error) {
            console.error('Error stopping screen share:', error);
        }
    }

    /**
     * Set local video element
     */
    setLocalVideoElement(videoElement) {
        this.localVideoElement = videoElement;
        if (this.localStream) {
            videoElement.srcObject = this.localStream;
        }
    }

    /**
     * Get remote stream for a peer
     */
    getRemoteStream(socketId) {
        return this.remoteStreams.get(socketId);
    }

    /**
     * Get all remote streams
     */
    getAllRemoteStreams() {
        return Array.from(this.remoteStreams.entries());
    }

    /**
     * Cleanup all connections and streams
     */
    cleanup() {
        // Close all peer connections
        this.peerConnections.forEach((peerConnection, socketId) => {
            peerConnection.close();
        });
        this.peerConnections.clear();

        // Stop all streams
        if (this.localStream) {
            this.localStream.getTracks().forEach(track => track.stop());
            this.localStream = null;
        }

        if (this.screenStream) {
            this.screenStream.getTracks().forEach(track => track.stop());
            this.screenStream = null;
        }

        this.remoteStreams.clear();
        this.isScreenSharing = false;
    }
}

