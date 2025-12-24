/**
 * Main Application - Orchestrates signaling, WebRTC, and UI
 */

class VideoConferenceApp {
    constructor() {
        this.signalingClient = new SignalingClient();
        this.webrtcManager = null;
        this.uiManager = new UIManager();
        
        this.roomId = null;
        this.displayName = null;
        this.socketId = null;
        this.participants = new Map(); // Map<socketId, displayName>
        
        this.isAudioMuted = false;
        this.isVideoOff = false;
        this.isScreenSharing = false;
        
        this.initialize();
    }

    /**
     * Initialize application
     */
    async initialize() {
        console.log('=== Starting initialization ===');
        console.log('Current URL:', window.location.href);
        console.log('Pathname:', window.location.pathname);
        
        // Get room ID and display name from URL
        // URL format: /room/{roomId}?name={displayName}
        const pathParts = window.location.pathname.split('/').filter(part => part.length > 0);
        console.log('Path parts:', pathParts);
        
        // Find room ID (should be after 'room' in path)
        const roomIndex = pathParts.indexOf('room');
        if (roomIndex !== -1 && roomIndex + 1 < pathParts.length) {
            this.roomId = pathParts[roomIndex + 1];
        } else if (pathParts.length > 0) {
            // Fallback: use last part of path
            this.roomId = pathParts[pathParts.length - 1];
        }
        
        const urlParams = new URLSearchParams(window.location.search);
        const nameParam = urlParams.get('name');
        
        // Only set displayName if name parameter exists and is not empty
        if (nameParam && nameParam.trim() !== '') {
            this.displayName = nameParam.trim();
        } else {
            this.displayName = null; // Explicitly set to null if no name
        }
        
        console.log('Extracted roomId:', this.roomId);
        console.log('Name parameter from URL:', nameParam);
        console.log('Display name set to:', this.displayName);

        // Check if we have a valid room ID
        if (!this.roomId || this.roomId === 'room' || this.roomId.length === 0) {
            console.error('Invalid or missing room ID');
            this.showError('Invalid room URL. Please use a valid room link.');
            this.updateConnectionStatus('Error: Invalid room ID');
            return;
        }

        // If no display name, show input form
        if (!this.displayName) {
            console.log('No display name provided in URL, showing name input form');
            this.updateConnectionStatus('Please enter your name to join');
            this.showNameInput();
            return;
        }
        
        console.log('Proceeding with room join...');

        // Initialize UI
        console.log('Initializing UI...');
        this.uiManager.initialize('videoGrid');
        this.updateRoomDisplay();
        this.updateConnectionStatus('Setting up connection...');

        // Setup event handlers
        console.log('Setting up event handlers...');
        this.setupEventHandlers();

        // Setup signaling callbacks FIRST (before connecting)
        console.log('Setting up signaling callbacks...');
        this.setupSignalingCallbacks();
        
        // Set up join room callback BEFORE connecting
        this.signalingClient.on('Connected', () => {
            console.log('✅ Connected callback triggered, joining room...');
            this.updateConnectionStatus('Connected to server, joining room...');
            setTimeout(() => {
                this.joinRoom();
            }, 100); // Small delay to ensure everything is ready
        });

        // Connect to signaling server
        console.log('Connecting to signaling server...');
        this.updateConnectionStatus('Connecting to signaling server...');
        
        // Connect immediately without testing first
        try {
            console.log('Attempting Socket.io connection...');
            this.signalingClient.connect();
            console.log('Connection initiated');
        } catch (error) {
            console.error('Error connecting:', error);
            this.showError(`Failed to connect: ${error.message}`);
            this.updateConnectionStatus('Connection failed');
            return;
        }
        
        // Check connection status periodically
        let connectionCheckCount = 0;
        const maxChecks = 20; // 10 seconds
        const connectionCheckInterval = setInterval(() => {
            connectionCheckCount++;
            const isConnected = this.signalingClient.isConnected();
            const socket = this.signalingClient.socket;
            const socketConnected = socket && socket.connected;
            
            console.log(`Connection check ${connectionCheckCount}/${maxChecks}:`, {
                isConnected: isConnected,
                socketConnected: socketConnected,
                socketId: this.socketId,
                hasSocket: !!socket
            });
            
            if (isConnected && socketConnected && !this.socketId) {
                console.log('✅ Connection detected, joining room...');
                this.updateConnectionStatus('Connection established, joining room...');
                clearInterval(connectionCheckInterval);
                this.joinRoom();
            } else if (connectionCheckCount >= maxChecks) {
                // Give up after 10 seconds
                console.error('❌ Connection timeout after 10 seconds');
                clearInterval(connectionCheckInterval);
                if (!isConnected && !socketConnected) {
                    const serverUrl = window.location.origin;
                    const errorMsg = `Failed to connect to server. Please verify:\n\n1. Server is running:\n   cd server\n   npm install\n   npm start\n\n2. Server URL: ${serverUrl}\n\n3. Check browser console (F12) for detailed errors`;
                    this.showError(errorMsg);
                    this.updateConnectionStatus('❌ Connection timeout - Server not running?');
                } else {
                    this.updateConnectionStatus('Connection timeout - Check console');
                }
            } else if (connectionCheckCount === 5) {
                // Show warning after 2.5 seconds
                this.updateConnectionStatus('Still connecting... (checking server)');
            }
        }, 500);
    }

    /**
     * Show name input section
     */
    showNameInput() {
        console.log('Showing name input section');
        const nameInputSection = document.getElementById('nameInputSection');
        const joinDisplayNameInput = document.getElementById('joinDisplayName');
        const joinWithNameBtn = document.getElementById('joinWithNameBtn');

        if (!nameInputSection || !joinDisplayNameInput || !joinWithNameBtn) {
            console.error('Name input elements not found in DOM');
            this.showError('Name input form not found. Please refresh the page.');
            return;
        }

        // Show the input section
        nameInputSection.classList.remove('hidden');
        this.uiManager.initialize('videoGrid');
        
        // Clear any previous value and focus
        joinDisplayNameInput.value = '';
        joinDisplayNameInput.focus();

        // Remove any existing event listeners by replacing the button
        const newJoinBtn = joinWithNameBtn.cloneNode(true);
        joinWithNameBtn.parentNode.replaceChild(newJoinBtn, joinWithNameBtn);

        // Handle Enter key on input
        joinDisplayNameInput.onkeypress = (e) => {
            if (e.key === 'Enter') {
                newJoinBtn.click();
            }
        };

        // Handle join button click
        newJoinBtn.addEventListener('click', () => {
            const name = joinDisplayNameInput.value.trim();
            console.log('Join button clicked, name entered:', name);
            
            if (name && name.length > 0) {
                this.displayName = name;
                console.log('Display name set to:', this.displayName);
                nameInputSection.classList.add('hidden');
                this.updateRoomDisplay();
                this.setupEventHandlers();
                
                // Setup callbacks FIRST
                this.setupSignalingCallbacks();
                
                // Then connect
                this.signalingClient.connect();
                
                // Wait for connection
                if (this.signalingClient.isConnected()) {
                    this.joinRoom();
                } else {
                    this.signalingClient.on('Connected', () => {
                        this.joinRoom();
                    });
                }
            } else {
                console.warn('Empty name provided, showing error');
                // Show visual feedback
                joinDisplayNameInput.style.borderColor = '#ef4444';
                joinDisplayNameInput.focus();
                setTimeout(() => {
                    joinDisplayNameInput.style.borderColor = '';
                }, 2000);
            }
        });
    }

    /**
     * Setup event handlers
     */
    setupEventHandlers() {
        // Control buttons
        const muteBtn = document.getElementById('muteBtn');
        const videoBtn = document.getElementById('videoBtn');
        const screenShareBtn = document.getElementById('screenShareBtn');
        const endCallBtn = document.getElementById('endCallBtn');

        muteBtn.addEventListener('click', () => this.toggleAudio());
        videoBtn.addEventListener('click', () => this.toggleVideo());
        screenShareBtn.addEventListener('click', () => this.toggleScreenShare());
        endCallBtn.addEventListener('click', () => this.endCall());

        // Handle page unload
        window.addEventListener('beforeunload', () => {
            this.cleanup();
        });

        // Handle visibility change (tab switch)
        document.addEventListener('visibilitychange', () => {
            if (document.hidden && this.webrtcManager) {
                // Optionally pause video when tab is hidden
            }
        });
    }

    /**
     * Setup signaling client callbacks
     */
    setupSignalingCallbacks() {
        console.log('Setting up signaling callbacks...');
        
        this.signalingClient.on('Connected', () => {
            console.log('✅ Connected to signaling server callback triggered');
            this.hideLoading();
        });

        this.signalingClient.on('Disconnected', (reason) => {
            console.log('Disconnected from signaling server:', reason);
            
            // Only show error if it's not a normal disconnect
            if (reason !== 'io client disconnect') {
                this.showError('Connection lost. Attempting to reconnect...');
            }
        });

        this.signalingClient.on('RoomJoined', async (data) => {
            console.log('✅ Room joined callback triggered:', data);
            this.socketId = data.yourSocketId;
            this.hideLoading();

            // Initialize WebRTC manager
            this.webrtcManager = new WebRTCManager(this.signalingClient);
            this.setupWebRTCCallbacks();

            // Initialize local stream (this will request permissions)
            try {
                await this.initializeLocalStream();
            } catch (error) {
                console.error('Failed to initialize local stream:', error);
                this.showError(error.message);
            }

            // Handle existing participants - create peer connections for them
            if (data.participants && data.participants.length > 0) {
                console.log('Found existing participants:', data.participants);
                data.participants.forEach(participant => {
                    console.log('Storing and connecting to existing participant:', participant.socketId, participant.displayName);
                    this.participants.set(participant.socketId, participant.displayName);
                    
                    // Create peer connection for existing participant
                    // Wait for local stream to be ready, then create connection
                    if (this.webrtcManager) {
                        // Wait a bit for local stream to be initialized
                        setTimeout(() => {
                            if (this.webrtcManager && this.webrtcManager.localStream) {
                                console.log(`Creating connection to existing participant: ${participant.socketId}`);
                                this.webrtcManager.handleParticipantJoined(participant.socketId, participant.displayName);
                            } else {
                                console.warn('Local stream not ready yet for existing participant connection');
                            }
                        }, 500);
                    }
                });
            } else {
                console.log('No existing participants in room');
            }
        });

        this.signalingClient.on('ParticipantJoined', (data) => {
            console.log('=== Participant Joined Event ===');
            console.log('Socket ID:', data.socketId);
            console.log('Display Name:', data.displayName);
            
            // Store participant name IMMEDIATELY
            this.participants.set(data.socketId, data.displayName);
            console.log('Participant stored. Current participants:', Array.from(this.participants.entries()));
            this.updateParticipantCount();
            
            // Create peer connection for new participant
            if (this.webrtcManager) {
                // Wait a bit to ensure local stream is ready
                setTimeout(() => {
                    if (this.webrtcManager && this.webrtcManager.localStream) {
                        console.log(`Creating connection to new participant: ${data.socketId}`);
                        this.webrtcManager.handleParticipantJoined(data.socketId, data.displayName);
                    } else {
                        console.warn('Local stream not ready yet, will retry');
                        // Retry after another second
                        setTimeout(() => {
                            if (this.webrtcManager && this.webrtcManager.localStream) {
                                this.webrtcManager.handleParticipantJoined(data.socketId, data.displayName);
                            }
                        }, 1000);
                    }
                }, 500);
            } else {
                console.warn('WebRTC manager not initialized yet');
            }
            
            // Update UI if remote video already exists for this participant
            if (this.webrtcManager) {
                const remoteStream = this.webrtcManager.getRemoteStream(data.socketId);
                if (remoteStream) {
                    console.log('Remote stream already exists, updating name in UI');
                    this.uiManager.updateParticipantName(data.socketId, data.displayName);
                }
            }
        });

        this.signalingClient.on('ParticipantLeft', (data) => {
            console.log('Participant left:', data);
            this.participants.delete(data.socketId);
            this.updateParticipantCount();
        });

        this.signalingClient.on('Error', (error) => {
            console.error('❌ Signaling error:', error);
            const errorMsg = error.message || error.toString() || 'An error occurred';
            this.showError(errorMsg);
            this.hideLoading();
        });
        
        console.log('Signaling callbacks set up');
    }

    /**
     * Setup WebRTC manager callbacks
     */
    setupWebRTCCallbacks() {
        // Remote stream added
        this.webrtcManager.onRemoteStreamAdded = (socketId, stream) => {
            console.log('=== Remote Stream Added ===');
            console.log('Socket ID:', socketId);
            console.log('Stream ID:', stream.id);
            console.log('Stream tracks:', stream.getTracks().map(t => `${t.kind}:${t.id}`));
            
            // Try to get display name from participants map
            let displayName = this.participants.get(socketId);
            console.log('Display name from participants map:', displayName);
            console.log('All stored participants:', Array.from(this.participants.entries()));
            
            if (!displayName) {
                console.warn('⚠️ No display name found for socketId:', socketId);
                console.warn('This might be a timing issue - name may arrive later');
                // Set a temporary name, will be updated when participant-joined event arrives
                displayName = 'Connecting...';
            }
            
            console.log('Adding remote video with name:', displayName);
            this.uiManager.addRemoteVideo(socketId, stream, displayName);
            this.updateParticipantCount();
            
            // If name was missing, check again after a short delay (in case it arrives late)
            if (displayName === 'Connecting...') {
                setTimeout(() => {
                    const updatedName = this.participants.get(socketId);
                    if (updatedName && updatedName !== 'Connecting...') {
                        console.log('Updating name from "Connecting..." to:', updatedName);
                        this.uiManager.updateParticipantName(socketId, updatedName);
                    }
                }, 1000);
            }
        };

        // Remote stream removed
        this.webrtcManager.onRemoteStreamRemoved = (socketId) => {
            this.uiManager.removeRemoteVideo(socketId);
            this.updateParticipantCount();
        };

        // Connection state change
        this.webrtcManager.onConnectionStateChange = (socketId, state) => {
            const statusMap = {
                'connected': 'connected',
                'connecting': 'connecting',
                'disconnected': 'disconnected',
                'failed': 'disconnected'
            };
            this.uiManager.updateConnectionStatus(socketId, statusMap[state] || 'connecting');
        };

        // ICE connection state change
        this.webrtcManager.onIceConnectionStateChange = (socketId, state) => {
            const statusMap = {
                'connected': 'connected',
                'checking': 'connecting',
                'disconnected': 'disconnected',
                'failed': 'disconnected'
            };
            this.uiManager.updateConnectionStatus(socketId, statusMap[state] || 'connecting');
        };

        // Remote audio state change (mute/unmute)
        this.webrtcManager.onRemoteAudioStateChange = (socketId, enabled) => {
            console.log(`Remote audio state changed for ${socketId}: ${enabled ? 'enabled' : 'muted'}`);
            if (enabled) {
                this.uiManager.hideMutedIndicator(socketId);
            } else {
                this.uiManager.showMutedIndicator(socketId);
            }
        };

        // Remote video state change (on/off)
        this.webrtcManager.onRemoteVideoStateChange = (socketId, enabled) => {
            console.log(`Remote video state changed for ${socketId}: ${enabled ? 'enabled' : 'disabled'}`);
            if (enabled) {
                this.uiManager.hideMutedIndicator(socketId);
            } else {
                this.uiManager.showVideoOffIndicator(socketId);
            }
        };

        // Local stream updated (for screen sharing)
        this.webrtcManager.onLocalStreamUpdated = (stream) => {
            console.log('Local stream updated, refreshing UI');
            this.uiManager.updateLocalVideoStream(stream);
        };
    }

    /**
     * Join room
     */
    joinRoom() {
        console.log('=== Joining Room ===');
        console.log('Room ID:', this.roomId);
        console.log('Display Name:', this.displayName);
        console.log('Socket ID:', this.socketId);
        
        if (!this.roomId) {
            console.error('Cannot join: missing roomId');
            this.showError('Missing room ID');
            this.updateConnectionStatus('Error: Missing room ID');
            return;
        }
        
        if (!this.displayName || this.displayName.trim() === '') {
            console.error('Cannot join: missing or empty displayName');
            this.showError('Please enter your display name');
            this.updateConnectionStatus('Error: Missing display name');
            // Show name input again
            this.showNameInput();
            return;
        }
        
        this.showLoading('Joining room...');
        this.updateConnectionStatus(`Joining room: ${this.roomId} as ${this.displayName}...`);
        console.log('Calling signalingClient.joinRoom with:', this.roomId, this.displayName);
        this.signalingClient.joinRoom(this.roomId, this.displayName);
    }

    /**
     * Initialize local media stream
     */
    async initializeLocalStream() {
        try {
            this.showLoading('Requesting camera and microphone access...');
            console.log('Initializing local stream...');
            
            const stream = await this.webrtcManager.initializeLocalStream();
            console.log('Local stream obtained:', stream);
            
            // Set local video element
            const localVideo = document.createElement('video');
            localVideo.autoplay = true;
            localVideo.playsInline = true;
            localVideo.muted = true; // Mute local video to avoid feedback
            this.webrtcManager.setLocalVideoElement(localVideo);
            
            // Add to UI
            this.uiManager.addLocalVideo(stream, this.displayName);
            this.hideLoading();
            console.log('Local video added to UI');
        } catch (error) {
            console.error('Error initializing local stream:', error);
            this.hideLoading();
            this.showError(`Failed to access camera/microphone: ${error.message}. Please check permissions.`);
        }
    }

    /**
     * Toggle audio (mute/unmute)
     */
    toggleAudio() {
        console.log('=== Toggle Audio Clicked ===');
        console.log('Current user:', this.displayName);
        console.log('Socket ID:', this.socketId);
        
        if (!this.webrtcManager) {
            console.error('WebRTC manager not initialized');
            return;
        }

        if (!this.webrtcManager.localStream) {
            console.error('Local stream not available');
            this.showError('Local stream not available. Please refresh the page.');
            return;
        }

        console.log('Local stream ID:', this.webrtcManager.localStream.id);
        this.isAudioMuted = this.webrtcManager.toggleAudio();
        
        const muteBtn = document.getElementById('muteBtn');
        const muteIcon = document.getElementById('muteIcon');
        const mutedIcon = document.getElementById('mutedIcon');

        if (this.isAudioMuted) {
            muteBtn.classList.remove('active');
            muteBtn.classList.add('inactive');
            muteIcon.classList.add('hidden');
            mutedIcon.classList.remove('hidden');
            this.uiManager.showMutedIndicator('local');
        } else {
            muteBtn.classList.remove('inactive');
            muteBtn.classList.add('active');
            muteIcon.classList.remove('hidden');
            mutedIcon.classList.add('hidden');
            this.uiManager.hideMutedIndicator('local');
        }
    }

    /**
     * Toggle video (on/off)
     */
    toggleVideo() {
        console.log('=== Toggle Video Clicked ===');
        console.log('Current user:', this.displayName);
        console.log('Socket ID:', this.socketId);
        
        if (!this.webrtcManager) {
            console.error('WebRTC manager not initialized');
            return;
        }

        if (!this.webrtcManager.localStream) {
            console.error('Local stream not available');
            this.showError('Local stream not available. Please refresh the page.');
            return;
        }

        console.log('Local stream ID:', this.webrtcManager.localStream.id);
        this.isVideoOff = !this.webrtcManager.toggleVideo();
        
        const videoBtn = document.getElementById('videoBtn');
        const videoOnIcon = document.getElementById('videoOnIcon');
        const videoOffIcon = document.getElementById('videoOffIcon');

        if (this.isVideoOff) {
            videoBtn.classList.remove('active');
            videoBtn.classList.add('inactive');
            videoOnIcon.classList.add('hidden');
            videoOffIcon.classList.remove('hidden');
            this.uiManager.showVideoOffIndicator('local');
        } else {
            videoBtn.classList.remove('inactive');
            videoBtn.classList.add('active');
            videoOnIcon.classList.remove('hidden');
            videoOffIcon.classList.add('hidden');
            this.uiManager.hideMutedIndicator('local');
        }
    }

    /**
     * Toggle screen sharing
     */
    async toggleScreenShare() {
        if (!this.webrtcManager) return;

        const screenShareBtn = document.getElementById('screenShareBtn');

        try {
            if (this.isScreenSharing) {
                await this.webrtcManager.stopScreenShare();
                this.isScreenSharing = false;
                screenShareBtn.classList.remove('active');
                screenShareBtn.classList.add('inactive');
                this.uiManager.hideScreenShareIndicator('local');
            } else {
                await this.webrtcManager.startScreenShare();
                this.isScreenSharing = true;
                screenShareBtn.classList.remove('inactive');
                screenShareBtn.classList.add('active');
                this.uiManager.showScreenShareIndicator('local');
            }
        } catch (error) {
            console.error('Error toggling screen share:', error);
            this.showError(`Failed to share screen: ${error.message}`);
        }
    }

    /**
     * End call
     */
    endCall() {
        if (confirm('Are you sure you want to end the call?')) {
            this.cleanup();
            window.location.href = '/';
        }
    }

    /**
     * Cleanup resources
     */
    cleanup() {
        try {
            if (this.webrtcManager) {
                this.webrtcManager.cleanup();
            }
            if (this.signalingClient) {
                this.signalingClient.disconnect();
            }
            this.uiManager.clear();
        } catch (error) {
            console.error('Error during cleanup:', error);
        }
    }

    /**
     * Update room display
     */
    updateRoomDisplay() {
        const roomIdDisplay = document.getElementById('roomIdDisplay');
        if (roomIdDisplay && this.roomId) {
            roomIdDisplay.textContent = `Room: ${this.roomId}`;
        }
    }

    /**
     * Update participant count
     */
    updateParticipantCount() {
        const count = this.uiManager.getParticipantCount();
        const countElement = document.getElementById('participantCountValue');
        if (countElement) {
            countElement.textContent = count;
        }
    }

    /**
     * Show loading message
     */
    showLoading(message = 'Loading...') {
        const loadingMessage = document.getElementById('loadingMessage');
        const loadingText = document.getElementById('loadingText');
        if (loadingMessage) {
            if (loadingText) {
                loadingText.textContent = message;
            } else {
                const p = loadingMessage.querySelector('p');
                if (p) p.textContent = message;
            }
            loadingMessage.classList.remove('hidden');
        }
    }
    

    /**
     * Update connection status
     */
    updateConnectionStatus(status) {
        console.log('Status update:', status);
        const statusElement = document.getElementById('connectionStatus');
        if (statusElement) {
            statusElement.textContent = status;
        } else {
            console.warn('Connection status element not found');
        }
    }

    /**
     * Hide loading message
     */
    hideLoading() {
        const loadingMessage = document.getElementById('loadingMessage');
        if (loadingMessage) {
            loadingMessage.classList.add('hidden');
        }
    }

    /**
     * Show error message
     */
    showError(message) {
        const errorMessage = document.getElementById('errorMessage');
        const errorText = document.getElementById('errorText');
        if (errorMessage) {
            if (errorText) {
                errorText.textContent = message;
            } else {
                errorMessage.textContent = message;
            }
            errorMessage.classList.remove('hidden');
            this.hideLoading();
            // Don't auto-hide errors, let user see them
        }
        console.error('Error displayed to user:', message);
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    console.log('DOM loaded, initializing app...');
    
    // Check if Socket.io is loaded
    if (typeof io === 'undefined') {
        const errorMsg = 'Socket.io library not loaded. Please check your internet connection.';
        console.error(errorMsg);
        const errorDiv = document.getElementById('errorMessage');
        if (errorDiv) {
            errorDiv.textContent = errorMsg;
            errorDiv.classList.remove('hidden');
        }
        const loadingMsg = document.getElementById('loadingMessage');
        if (loadingMsg) {
            loadingMsg.classList.add('hidden');
        }
        return;
    }
    console.log('Socket.io loaded:', typeof io);
    
    // Check for WebRTC support
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const errorMsg = 'WebRTC is not supported in this browser. Please use Chrome or Firefox.';
        alert(errorMsg);
        console.error(errorMsg);
        const errorDiv = document.getElementById('errorMessage');
        if (errorDiv) {
            errorDiv.textContent = errorMsg;
            errorDiv.classList.remove('hidden');
        }
        const loadingMsg = document.getElementById('loadingMessage');
        if (loadingMsg) {
            loadingMsg.classList.add('hidden');
        }
        return;
    }

    try {
        console.log('Creating VideoConferenceApp instance...');
        window.app = new VideoConferenceApp();
        console.log('✅ App instance created');
    } catch (error) {
        console.error('❌ Error initializing app:', error);
        console.error('Error stack:', error.stack);
        const errorDiv = document.getElementById('errorMessage');
        const errorText = document.getElementById('errorText');
        if (errorDiv) {
            const msg = `Error initializing application: ${error.message}`;
            if (errorText) {
                errorText.textContent = msg;
            } else {
                errorDiv.textContent = msg;
            }
            errorDiv.classList.remove('hidden');
        }
        const loadingMsg = document.getElementById('loadingMessage');
        if (loadingMsg) {
            loadingMsg.classList.add('hidden');
        }
        const statusEl = document.getElementById('connectionStatus');
        if (statusEl) {
            statusEl.textContent = '❌ Initialization failed - Check console';
        }
    }
});

