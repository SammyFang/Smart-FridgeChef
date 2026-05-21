// --- Netlify Function Endpoints ---
const FUNCTION_BASE = `${window.location.origin}/.netlify/functions`;
const API_ENDPOINTS = {
  health: `${FUNCTION_BASE}/health`,
  detectIngredients: `${FUNCTION_BASE}/detect-ingredients`,
  generateRecipe: `${FUNCTION_BASE}/generate-recipe`,
  generateImage: `${FUNCTION_BASE}/generate-image`,
  searchYoutube: `${FUNCTION_BASE}/search-youtube`,
  nearbyStores: `${FUNCTION_BASE}/nearby-stores`
};

const sessionCache = {
  ingredients: new Map(),
  recipes: new Map(),
  images: new Map(),
  videos: new Map(),
  stores: new Map()
};

// --- App State ---
const state = {
  currentStep: "extract",
  activeTab: "text", // "text", "image", or "voice"
  selectedChef: "grandma",
  ingredients: [],
  uncertainIngredients: [],
  selectedFile: null,
  recipeData: null,
  isRecording: false,
  recognition: null,
  editingUncertainIndex: -1
};

// --- DOM Elements ---
const el = {
  // Navigation & Banner
  apiBanner: document.getElementById("api-status-banner"),
  statusText: document.getElementById("status-text"),
  
  // Steps Sections
  stepExtract: document.getElementById("step-extract"),
  stepConfirm: document.getElementById("step-confirm"),
  stepChef: document.getElementById("step-chef"),
  stepLoading: document.getElementById("step-loading"),
  stepRecipe: document.getElementById("step-recipe"),
  
  // Step 1: Extract
  tabText: document.getElementById("tab-text"),
  tabImage: document.getElementById("tab-image"),
  tabVoice: document.getElementById("tab-voice"),
  panelText: document.getElementById("panel-text"),
  panelImage: document.getElementById("panel-image"),
  panelVoice: document.getElementById("panel-voice"),
  ingredientsText: document.getElementById("ingredients-text"),
  btnClearText: document.getElementById("btn-clear-text"),
  btnExampleText: document.getElementById("btn-example-text"),
  dropZone: document.getElementById("drop-zone"),
  fileInput: document.getElementById("file-input"),
  imagePreviewContainer: document.getElementById("image-preview-container"),
  imagePreview: document.getElementById("image-preview"),
  btnRemoveImage: document.getElementById("btn-remove-image"),
  btnAnalyze: document.getElementById("btn-analyze"),
  
  // Voice Input Panel
  btnRecordVoice: document.getElementById("btn-record-voice"),
  voiceStatusText: document.getElementById("voice-status-text"),
  voiceTranscriptContainer: document.getElementById("voice-transcript-container"),
  voiceTranscriptText: document.getElementById("voice-transcript-text"),
  
  // Step 2: Confirm
  tagsList: document.getElementById("ingredients-tags-list"),
  uncertainSection: document.getElementById("uncertain-section"),
  uncertainTagsList: document.getElementById("uncertain-tags-list"),
  inputNewTag: document.getElementById("input-new-tag"),
  btnAddTag: document.getElementById("btn-add-tag"),
  btnBackToInput: document.getElementById("btn-back-to-input"),
  btnConfirmIngredients: document.getElementById("btn-confirm-ingredients"),
  
  // Step 3: Chef
  chefRadioGroup: document.getElementsByName("chef-choice"),
  btnBackToConfirm: document.getElementById("btn-back-to-confirm"),
  btnGenerateRecipe: document.getElementById("btn-generate-recipe"),
  
  // Loading
  loadingTitle: document.getElementById("loading-title"),
  loadingSubtitle: document.getElementById("loading-subtitle"),
  
  // Recipe Output
  recipeTitle: document.getElementById("recipe-title"),
  recipeChefPortrait: document.getElementById("recipe-chef-portrait"),
  recipeChefBadge: document.getElementById("recipe-chef-badge"),
  recipePrepTime: document.getElementById("recipe-prep-time"),
  recipeCookTime: document.getElementById("recipe-cook-time"),
  recipeDifficulty: document.getElementById("recipe-difficulty"),
  recipeImage: document.getElementById("recipe-image"),
  recipeImageFallback: document.getElementById("recipe-image-fallback"),
  recipeImageOverlay: document.getElementById("recipe-image-overlay"),
  recipeDescription: document.getElementById("recipe-description"),
  recipeFridgeIngredients: document.getElementById("recipe-fridge-ingredients"),
  recipePantryIngredients: document.getElementById("recipe-pantry-ingredients"),
  
  // Optional Missing Ingredients & Places
  missingIngredientsSection: document.getElementById("missing-ingredients-section"),
  recipeMissingIngredients: document.getElementById("recipe-missing-ingredients"),
  btnFindStores: document.getElementById("btn-find-stores"),
  placesStatus: document.getElementById("places-status"),
  placesListContainer: document.getElementById("places-list-container"),
  
  recipeStepsList: document.getElementById("recipe-steps-list"),
  recipeChefTipText: document.getElementById("recipe-chef-tip-text"),
  
  // YouTube Video Helper
  youtubeSection: document.getElementById("youtube-section"),
  youtubeErrorMessage: document.getElementById("youtube-error-message"),
  youtubeContentContainer: document.getElementById("youtube-content-container"),
  youtubePrimaryPlayer: document.getElementById("youtube-primary-player"),
  youtubePrimaryTitle: document.getElementById("youtube-primary-title"),
  youtubePrimaryChannel: document.getElementById("youtube-primary-channel"),
  youtubePrimaryLink: document.getElementById("youtube-primary-link"),
  youtubeAlternativesContainer: document.getElementById("youtube-alternatives-container"),
  youtubeFacade: document.getElementById("youtube-facade"),
  youtubeFacadeThumb: document.getElementById("youtube-facade-thumb"),
  
  // Actions
  btnPrint: document.getElementById("btn-print"),
  btnReset: document.getElementById("btn-reset"),
  
  // Sleek Toast Container
  toastContainer: document.getElementById("toast-container")
};

// --- Chef Details Helper ---
const chefMeta = {
  grandma: {
    avatar: "👵",
    badge: "Grandma's Comfort",
    loadingText: "Grandma is putting on her apron and preheating the oven...",
    bodyClass: "theme-grandma"
  },
  chef: {
    avatar: "👨‍🍳",
    badge: "Chef's Masterpiece",
    loadingText: "The Chef is preparing the mise en place and checking the pan temp...",
    bodyClass: "theme-chef"
  },
  budget: {
    avatar: "📉",
    badge: "Zero-Waste Meal",
    loadingText: "The Planner is calculating portions and saving every scrap...",
    bodyClass: "theme-budget"
  },
  chaotic: {
    avatar: "⚡",
    badge: "Chaotic Mashup",
    loadingText: "The Fusionist is throwing spices together and turning up the music...",
    bodyClass: "theme-chaotic"
  }
};

// --- Youtube Videos State ---
let currentVideos = [];

// --- Sleek Custom Toast Notifications ---
function showToast(message, type = "info", title = "") {
  if (!el.toastContainer) {
    el.toastContainer = document.getElementById("toast-container");
    if (!el.toastContainer) return;
  }

  const icons = {
    success: "✓",
    error: "✕",
    warning: "⚠",
    info: "ℹ"
  };

  if (!title) {
    const titles = {
      success: "Success",
      error: "Error",
      warning: "Warning",
      info: "Notice"
    };
    title = titles[type] || "Notice";
  }

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.setAttribute("role", "alert");
  toast.setAttribute("aria-live", type === "error" ? "assertive" : "polite");

  toast.innerHTML = `
    <span class="toast-icon">${icons[type] || "ℹ"}</span>
    <div class="toast-content">
      <div class="toast-title">${title}</div>
      <div class="toast-msg">${message}</div>
    </div>
    <button class="toast-close" aria-label="Close notification">✕</button>
  `;

  const closeBtn = toast.querySelector(".toast-close");
  closeBtn.addEventListener("click", () => {
    dismissToast(toast);
  });

  el.toastContainer.appendChild(toast);

  // Trigger browser reflow
  toast.offsetHeight;

  toast.classList.add("show");

  const autoDismissTimer = setTimeout(() => {
    dismissToast(toast);
  }, 4500);

  toast.dataset.timerId = autoDismissTimer;
}

function dismissToast(toast) {
  if (toast.dataset.dismissed) return;
  toast.dataset.dismissed = "true";

  if (toast.dataset.timerId) {
    clearTimeout(Number(toast.dataset.timerId));
  }

  toast.classList.remove("show");
  toast.classList.add("hide");

  setTimeout(() => {
    toast.remove();
  }, 400);
}

function parseFriendlyError(error) {
  const msg = typeof error === "string" ? error : (error.message || "An unexpected error occurred.");
  
  if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("quota")) {
    return "Our AI kitchen is currently very busy (Gemini API rate limit exceeded). Please wait a few seconds and try again!";
  }
  if (msg.includes("Failed to fetch") || msg.includes("offline") || msg.includes("NetworkError")) {
    return "Cannot connect to the kitchen server. Please make sure Netlify Functions are available.";
  }
  if (msg.includes("not configured") || msg.includes("Environment Variables")) {
    return msg;
  }
  if (msg.includes("API key") || msg.includes("API_KEY")) {
    return "An API key is missing or invalid. Please check the Netlify environment variables.";
  }
  return msg;
}

function normalizedIngredientKey(ingredients) {
  return (ingredients || [])
    .map(item => String(item).trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join("|");
}

function textDetectionKey(input) {
  return `text:${String(input).trim().toLowerCase().replace(/\s+/g, " ")}`;
}

function imageDetectionKey(file) {
  return `image:${file.name}:${file.size}:${file.lastModified}:${file.type}`;
}

// --- Initialization & API Health Check ---
window.addEventListener("DOMContentLoaded", () => {
  checkApiHealth();
  setupEventListeners();
});

function checkApiHealth() {
  fetch(API_ENDPOINTS.health)
    .then(res => res.json())
    .then(data => {
      if (data.status === "active") {
        if (data.api_key_configured) {
          el.apiBanner.className = "status-banner status-online";
          el.statusText.textContent = "Server Online • API Configured";
        } else {
          el.apiBanner.className = "status-banner status-offline";
          el.statusText.textContent = "API Key Missing • Configure Netlify environment variables";
        }
      }
    })
    .catch(() => {
      el.apiBanner.className = "status-banner status-offline";
      el.statusText.textContent = "Offline • Cannot connect to server";
    });
}

// --- Step Transition Control ---
function showStep(stepId) {
  state.currentStep = stepId;
  const sections = [el.stepExtract, el.stepConfirm, el.stepChef, el.stepLoading, el.stepRecipe];
  
  sections.forEach(sec => {
    sec.classList.remove("active");
  });
  
  setTimeout(() => {
    if (stepId === "extract") el.stepExtract.classList.add("active");
    if (stepId === "confirm") el.stepConfirm.classList.add("active");
    if (stepId === "chef") el.stepChef.classList.add("active");
    if (stepId === "loading") el.stepLoading.classList.add("active");
    if (stepId === "recipe") el.stepRecipe.classList.add("active");
  }, 50);
}

// --- Setup Event Listeners ---
function setupEventListeners() {
  // Tab Switching
  el.tabText.addEventListener("click", () => switchTab("text"));
  el.tabImage.addEventListener("click", () => switchTab("image"));
  el.tabVoice.addEventListener("click", () => switchTab("voice"));

  // Text Panel actions
  el.btnClearText.addEventListener("click", () => el.ingredientsText.value = "");
  el.btnExampleText.addEventListener("click", loadExampleText);

  // Drag and Drop Zone
  el.dropZone.addEventListener("click", () => el.fileInput.click());
  el.fileInput.addEventListener("change", handleFileSelect);
  el.dropZone.addEventListener("dragover", e => {
    e.preventDefault();
    el.dropZone.classList.add("dragover");
  });
  el.dropZone.addEventListener("dragleave", () => el.dropZone.classList.remove("dragover"));
  el.dropZone.addEventListener("drop", e => {
    e.preventDefault();
    el.dropZone.classList.remove("dragover");
    if (e.dataTransfer.files.length) {
      el.fileInput.files = e.dataTransfer.files;
      handleFileSelect();
    }
  });
  el.btnRemoveImage.addEventListener("click", e => {
    e.stopPropagation();
    clearImagePreview();
  });

  // Voice Input Action
  el.btnRecordVoice.addEventListener("click", toggleRecording);

  // Extract Action
  el.btnAnalyze.addEventListener("click", analyzeIngredients);

  // Confirm Panel Action
  el.btnAddTag.addEventListener("click", addTagFromInput);
  el.inputNewTag.addEventListener("keydown", e => {
    if (e.key === "Enter") addTagFromInput();
  });
  el.btnBackToInput.addEventListener("click", () => showStep("extract"));
  el.btnConfirmIngredients.addEventListener("click", () => {
    if (state.ingredients.length === 0) {
      showToast("Please add at least one ingredient before confirming.", "warning", "Ingredients Required");
      return;
    }
    showStep("chef");
  });

  // Chef Selection Action
  Array.from(el.chefRadioGroup).forEach(radio => {
    radio.addEventListener("change", e => {
      const chefId = e.target.value;
      state.selectedChef = chefId;
      document.body.className = chefMeta[chefId].bodyClass;
    });
  });
  
  el.btnBackToConfirm.addEventListener("click", () => showStep("confirm"));
  el.btnGenerateRecipe.addEventListener("click", generateRecipe);

  // Print & Reset Actions
  el.btnPrint.addEventListener("click", () => window.print());
  el.btnReset.addEventListener("click", resetApp);

  // Places search action
  el.btnFindStores.addEventListener("click", findNearbyStores);
}

// --- Tab Controller ---
function switchTab(tabId) {
  state.activeTab = tabId;
  el.tabText.classList.toggle("active", tabId === "text");
  el.tabImage.classList.toggle("active", tabId === "image");
  el.tabVoice.classList.toggle("active", tabId === "voice");
  
  el.panelText.classList.toggle("active", tabId === "text");
  el.panelImage.classList.toggle("active", tabId === "image");
  el.panelVoice.classList.toggle("active", tabId === "voice");
  
  // If leaving voice tab, stop recording
  if (tabId !== "voice" && state.isRecording) {
    stopRecording();
  }
}

function loadExampleText() {
  el.ingredientsText.value = "eggs, spinach, leftover white rice, a block of cheddar, half an onion, two carrots, limp celery";
}

// --- Image Upload & Compression Handling ---
function handleFileSelect() {
  const file = el.fileInput.files[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    showToast("Please select a valid image file (JPG, PNG, WEBP).", "warning", "Invalid File Type");
    return;
  }

  if (file.size > 10 * 1024 * 1024) {
    showToast("Image is too large. Max size is 10MB.", "warning", "File Too Large");
    return;
  }

  state.selectedFile = file;

  const reader = new FileReader();
  reader.onload = e => {
    el.imagePreview.src = e.target.result;
    el.imagePreviewContainer.style.display = "block";
    el.dropZone.querySelector(".upload-prompt").style.display = "none";
  };
  reader.readAsDataURL(file);
}

function clearImagePreview() {
  state.selectedFile = null;
  el.fileInput.value = "";
  el.imagePreview.src = "";
  el.imagePreviewContainer.style.display = "none";
  el.dropZone.querySelector(".upload-prompt").style.display = "block";
}

// Compress / Resize Image helper using canvas
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(img.src);
      const canvas = document.createElement("canvas");
      let width = img.width;
      let height = img.height;
      
      const MAX_DIMENSION = 1024;
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
        const scale = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Canvas to Blob conversion failed"));
        }
      }, "image/jpeg", 0.82);
    };
    img.onerror = (err) => {
      reject(err);
    };
  });
}

// --- Voice Recognition Interface ---
function initVoiceRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    el.voiceStatusText.textContent = "Speech recognition is not supported in this browser. Please use Chrome, Edge, or Safari.";
    el.btnRecordVoice.disabled = true;
    return;
  }

  state.recognition = new SpeechRecognition();
  state.recognition.continuous = false;
  state.recognition.interimResults = true;
  state.recognition.lang = "en-US";

  state.recognition.onstart = () => {
    state.isRecording = true;
    el.btnRecordVoice.classList.add("recording");
    el.voiceStatusText.textContent = "Listening... Speak now.";
    el.voiceTranscriptContainer.style.display = "block";
  };

  state.recognition.onerror = event => {
    console.error("Speech recognition error:", event.error);
    el.voiceStatusText.textContent = `Error: ${event.error}. Try again.`;
    stopRecording();
  };

  state.recognition.onend = () => {
    stopRecording();
  };

  state.recognition.onresult = event => {
    let interimTranscript = "";
    let finalTranscript = "";

    for (let i = event.resultIndex; i < event.results.length; ++i) {
      if (event.results[i].isFinal) {
        finalTranscript += event.results[i][0].transcript;
      } else {
        interimTranscript += event.results[i][0].transcript;
      }
    }

    const currentText = finalTranscript || interimTranscript;
    if (currentText.trim()) {
      el.voiceTranscriptText.textContent = currentText;
    }
  };
}

function startRecording() {
  if (!state.recognition) {
    initVoiceRecognition();
  }
  if (state.recognition) {
    try {
      el.voiceTranscriptText.textContent = "";
      state.recognition.start();
    } catch (e) {
      console.error("Failed to start SpeechRecognition:", e);
    }
  }
}

function stopRecording() {
  state.isRecording = false;
  el.btnRecordVoice.classList.remove("recording");
  if (state.recognition) {
    try {
      state.recognition.stop();
    } catch (e) {}
  }
  
  if (!el.voiceTranscriptText.textContent.trim()) {
    el.voiceStatusText.textContent = "Tap the microphone to speak ingredients";
  } else {
    el.voiceStatusText.textContent = "Speech captured! Ready to analyze.";
  }
}

function toggleRecording() {
  if (state.isRecording) {
    stopRecording();
  } else {
    startRecording();
  }
}

// --- API Calls ---

// Helper to convert file to base64
function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64String = reader.result.split(',')[1];
      resolve(base64String);
    };
    reader.onerror = (error) => reject(error);
    reader.readAsDataURL(file);
  });
}

// Extract ingredients from Text, Voice, or Image
function applyDetectedIngredients(data) {
  state.ingredients = data.ingredients || [];
  state.uncertainIngredients = data.uncertain_ingredients || [];
  renderTags();
  renderUncertainTags();
  showStep("confirm");
}

async function analyzeIngredients() {
  if (el.btnAnalyze.disabled) return;

  let requestUrl = "";
  let requestOptions = {};
  let cacheKey = "";

  if (state.activeTab === "text") {
    const textVal = el.ingredientsText.value.trim();
    if (!textVal) {
      showToast("Please type a list of ingredients in your fridge.", "warning", "Input Empty");
      return;
    }

    el.loadingTitle.textContent = "Analyzing ingredients...";
    el.loadingSubtitle.textContent = "Gemini is translating your list into clean ingredients...";
    
    cacheKey = textDetectionKey(textVal);
    requestUrl = API_ENDPOINTS.detectIngredients;
    requestOptions = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: textVal })
    };

  } else if (state.activeTab === "voice") {
    const voiceText = el.voiceTranscriptText.textContent.trim();
    if (!voiceText) {
      showToast("Please speak some ingredients or record again before analyzing.", "warning", "No Speech Detected");
      return;
    }

    el.loadingTitle.textContent = "Analyzing ingredients...";
    el.loadingSubtitle.textContent = "Gemini is translating your voice transcript into clean ingredients...";
    
    cacheKey = textDetectionKey(voiceText);
    requestUrl = API_ENDPOINTS.detectIngredients;
    requestOptions = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: voiceText })
    };

  } else {
    // Image mode
    if (!state.selectedFile) {
      showToast("Please upload a photo of your fridge ingredients first.", "warning", "No Image Uploaded");
      return;
    }

    cacheKey = imageDetectionKey(state.selectedFile);
    el.loadingTitle.textContent = "Scanning photo...";
    el.loadingSubtitle.textContent = "Gemini is compressing and scanning your photo...";
    
    let uploadFile = state.selectedFile;
    try {
      el.loadingSubtitle.textContent = "Compressing image for faster upload...";
      const compressedBlob = await compressImage(uploadFile);
      uploadFile = new File([compressedBlob], uploadFile.name, {
        type: "image/jpeg",
        lastModified: Date.now()
      });
    } catch (err) {
      console.warn("Compression failed, using original file:", err);
    }

    el.loadingSubtitle.textContent = "Gemini is recognizing ingredients in your fridge photo...";
    
    let base64Data;
    try {
      base64Data = await readFileAsBase64(uploadFile);
    } catch (err) {
      showToast("Failed to read image file.", "error", "File Error");
      return;
    }

    requestUrl = API_ENDPOINTS.detectIngredients;
    requestOptions = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image: base64Data,
        mimeType: uploadFile.type || "image/jpeg"
      })
    };
  }

  const cachedDetection = sessionCache.ingredients.get(cacheKey);
  if (cachedDetection) {
    applyDetectedIngredients(cachedDetection);
    return;
  }

  // Disable button to prevent double submissions and transition to loading step
  el.btnAnalyze.disabled = true;
  showStep("loading");

  try {
    const response = await fetch(requestUrl, requestOptions);

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.detail || "Server error extracting ingredients.");
    }

    const data = await response.json();
    sessionCache.ingredients.set(cacheKey, data);
    applyDetectedIngredients(data);

  } catch (err) {
    showToast(parseFriendlyError(err.message), "error", "Extraction Error");
    showStep("extract");
  } finally {
    el.btnAnalyze.disabled = false;
  }
}


// Render dynamic tags
function renderTags() {
  el.tagsList.innerHTML = "";
  if (state.ingredients.length === 0) {
    el.tagsList.innerHTML = `<p style="color:var(--theme-text-muted);font-style:italic;font-size:0.95rem;">No ingredients added yet.</p>`;
    return;
  }

  state.ingredients.forEach((ing, index) => {
    const tag = document.createElement("div");
    tag.className = "ingredient-tag";
    tag.innerHTML = `
      <span>${ing}</span>
      <span class="tag-remove-icon">✕</span>
    `;
    tag.addEventListener("click", () => removeTag(index));
    el.tagsList.appendChild(tag);
  });
}

function removeTag(index) {
  state.ingredients.splice(index, 1);
  renderTags();
}

function addTagFromInput() {
  const val = el.inputNewTag.value.trim().toLowerCase();
  if (!val) return;
  if (state.ingredients.includes(val)) {
    showToast(`"${val}" is already in your ingredients list.`, "warning", "Duplicate Ingredient");
    el.inputNewTag.value = "";
    return;
  }
  state.ingredients.push(val);
  renderTags();
  el.inputNewTag.value = "";
  el.inputNewTag.focus();
}

// Render low-confidence/uncertain ingredients
function renderUncertainTags() {
  el.uncertainTagsList.innerHTML = "";
  if (!state.uncertainIngredients || state.uncertainIngredients.length === 0) {
    el.uncertainSection.style.display = "none";
    return;
  }

  el.uncertainSection.style.display = "block";

  state.uncertainIngredients.forEach((ing, index) => {
    const tag = document.createElement("div");
    tag.className = "uncertain-tag";
    
    if (state.editingUncertainIndex === index) {
      tag.classList.add("editing");
      
      const input = document.createElement("input");
      input.type = "text";
      input.className = "uncertain-edit-input";
      input.value = ing;
      tag.appendChild(input);
      
      const actionsDiv = document.createElement("div");
      actionsDiv.className = "uncertain-tag-actions";
      
      // Save button
      const saveBtn = document.createElement("button");
      saveBtn.className = "uncertain-btn save-btn";
      saveBtn.title = "Save rename";
      saveBtn.innerHTML = "✓";
      saveBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const newVal = input.value.trim().toLowerCase();
        if (newVal) {
          state.uncertainIngredients[index] = newVal;
        } else {
          state.uncertainIngredients.splice(index, 1);
        }
        state.editingUncertainIndex = -1;
        renderUncertainTags();
      });
      
      // Cancel button
      const cancelBtn = document.createElement("button");
      cancelBtn.className = "uncertain-btn cancel-btn";
      cancelBtn.title = "Cancel";
      cancelBtn.innerHTML = "✕";
      cancelBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        state.editingUncertainIndex = -1;
        renderUncertainTags();
      });
      
      // Support Enter/Escape keys
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          saveBtn.click();
        } else if (e.key === "Escape") {
          e.preventDefault();
          cancelBtn.click();
        }
      });
      
      actionsDiv.appendChild(saveBtn);
      actionsDiv.appendChild(cancelBtn);
      tag.appendChild(actionsDiv);
      
      // Focus input
      setTimeout(() => input.focus(), 50);
      
    } else {
      const nameSpan = document.createElement("span");
      nameSpan.textContent = ing;
      tag.appendChild(nameSpan);

      const actionsDiv = document.createElement("div");
      actionsDiv.className = "uncertain-tag-actions";

      // Confirm button
      const confirmBtn = document.createElement("button");
      confirmBtn.className = "uncertain-btn confirm-btn";
      confirmBtn.title = "Confirm ingredient";
      confirmBtn.innerHTML = "✓";
      confirmBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        confirmUncertainTag(index);
      });

      // Edit button
      const editBtn = document.createElement("button");
      editBtn.className = "uncertain-btn edit-btn";
      editBtn.title = "Rename ingredient";
      editBtn.innerHTML = "✎";
      editBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        state.editingUncertainIndex = index;
        renderUncertainTags();
      });

      // Remove button
      const removeBtn = document.createElement("button");
      removeBtn.className = "uncertain-btn remove-btn";
      removeBtn.title = "Remove ingredient";
      removeBtn.innerHTML = "✕";
      removeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        removeUncertainTag(index);
      });

      actionsDiv.appendChild(confirmBtn);
      actionsDiv.appendChild(editBtn);
      actionsDiv.appendChild(removeBtn);
      tag.appendChild(actionsDiv);
    }

    el.uncertainTagsList.appendChild(tag);
  });
}

function confirmUncertainTag(index) {
  const ing = state.uncertainIngredients[index];
  state.uncertainIngredients.splice(index, 1);
  if (!state.ingredients.includes(ing)) {
    state.ingredients.push(ing);
  }
  renderTags();
  renderUncertainTags();
}

function removeUncertainTag(index) {
  state.uncertainIngredients.splice(index, 1);
  renderUncertainTags();
}

async function generateRecipe() {
  if (state.ingredients.length === 0) {
    showToast("Your ingredients list is empty. Go back and add some!", "warning", "Empty Ingredients List");
    return;
  }

  if (el.btnGenerateRecipe.disabled) return;
  el.btnGenerateRecipe.disabled = true;

  const chefInfo = chefMeta[state.selectedChef];
  el.loadingTitle.textContent = "Cooking up your recipe...";
  el.loadingSubtitle.textContent = chefInfo.loadingText;
  showStep("loading");

  try {
    const recipeCacheKey = `${state.selectedChef}:${normalizedIngredientKey(state.ingredients)}`;
    let recipe = sessionCache.recipes.get(recipeCacheKey);

    if (!recipe) {
      const response = await fetch(API_ENDPOINTS.generateRecipe, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ingredients: state.ingredients,
          chef: state.selectedChef
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || "Server error cooking recipe.");
      }

      recipe = await response.json();
      sessionCache.recipes.set(recipeCacheKey, recipe);
    }

    state.recipeData = recipe;
    renderRecipeCard(recipe);
    showStep("recipe");

    // Generate the image and load related videos only after recipe text exists.
    generateRecipeImage(recipe);
    loadYoutubeVideos(recipe.title, state.ingredients);

  } catch (err) {
    showToast(parseFriendlyError(err.message), "error", "Recipe Error");
    showStep("chef");
  } finally {
    el.btnGenerateRecipe.disabled = false;
  }
}

function renderRecipeImage(imageBase64) {
  if (imageBase64 && imageBase64 !== "fallback") {
    el.recipeImage.src = `data:image/jpeg;base64,${imageBase64}`;
    el.recipeImage.classList.add("loaded");
    el.recipeImageFallback.style.display = "none";
    el.recipeImageOverlay.style.display = "block";
  } else {
    el.recipeImage.src = "";
    el.recipeImage.classList.remove("loaded");
    el.recipeImageFallback.style.display = "flex";
    el.recipeImageOverlay.style.display = "none";
  }
}

async function generateRecipeImage(recipe) {
  if (!recipe || !recipe.imagePrompt) return;

  const prompt = String(recipe.imagePrompt).trim();
  const cachedImage = sessionCache.images.get(prompt);
  if (cachedImage) {
    recipe.imageBase64 = cachedImage;
    if (state.recipeData === recipe) renderRecipeImage(cachedImage);
    return;
  }

  try {
    const response = await fetch(API_ENDPOINTS.generateImage, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.detail || "Server error generating the recipe image.");
    }

    const imageBase64 = data.imageBase64 || "fallback";
    sessionCache.images.set(prompt, imageBase64);
    recipe.imageBase64 = imageBase64;

    if (state.recipeData === recipe) {
      renderRecipeImage(imageBase64);
    }
  } catch (err) {
    console.warn("Image generation unavailable:", err.message || err);
    recipe.imageBase64 = "fallback";
    if (state.recipeData === recipe) renderRecipeImage("fallback");
  }
}

// Render generated recipe
function renderRecipeCard(recipe) {
  const chefInfo = chefMeta[state.selectedChef];

  // Set textual details
  el.recipeTitle.textContent = recipe.title;
  el.recipeChefPortrait.textContent = chefInfo.avatar;
  el.recipeChefBadge.textContent = chefInfo.badge;
  el.recipePrepTime.textContent = recipe.prepTime || "10 mins";
  el.recipeCookTime.textContent = recipe.cookTime || "15 mins";
  el.recipeDifficulty.textContent = recipe.difficulty || "Easy";
  el.recipeDescription.textContent = `"${recipe.description}"`;
  el.recipeChefTipText.textContent = `"${recipe.chefTip}"`;

  renderRecipeImage(recipe.imageBase64);

  // Render fridge ingredients checklist
  el.recipeFridgeIngredients.innerHTML = "";
  (recipe.ingredientsFromFridge || []).forEach(ing => {
    const li = createChecklistItem(ing);
    el.recipeFridgeIngredients.appendChild(li);
  });

  // Render pantry ingredients checklist
  el.recipePantryIngredients.innerHTML = "";
  (recipe.pantryStaples || []).forEach(staple => {
    const li = createChecklistItem(staple);
    el.recipePantryIngredients.appendChild(li);
  });

  // Render optional missing ingredients
  el.recipeMissingIngredients.innerHTML = "";
  el.placesListContainer.innerHTML = "";
  el.placesListContainer.style.display = "none";
  el.placesStatus.style.display = "none";

  if (recipe.optionalMissingIngredients && recipe.optionalMissingIngredients.length > 0) {
    el.missingIngredientsSection.style.display = "block";
    recipe.optionalMissingIngredients.forEach(ing => {
      const li = createChecklistItem(ing);
      el.recipeMissingIngredients.appendChild(li);
    });
  } else {
    el.missingIngredientsSection.style.display = "none";
  }

  // Render step directions
  el.recipeStepsList.innerHTML = "";
  (recipe.steps || []).forEach((step, idx) => {
    const li = document.createElement("li");
    li.className = "step-direction-item";
    li.innerHTML = `
      <div class="step-number">${idx + 1}</div>
      <div class="step-content">${step}</div>
    `;
    
    // Toggle checked status on click of step
    li.addEventListener("click", () => {
      li.classList.toggle("checked");
    });
    
    el.recipeStepsList.appendChild(li);
  });
}

// Helper to create checkable items
function createChecklistItem(text) {
  const li = document.createElement("li");
  li.className = "checklist-item";
  
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "checklist-input";
  
  const label = document.createElement("span");
  label.className = "checklist-text";
  label.textContent = text;
  
  li.appendChild(checkbox);
  li.appendChild(label);
  
  // Click listener for row toggle
  li.addEventListener("click", (e) => {
    if (e.target !== checkbox) {
      checkbox.checked = !checkbox.checked;
    }
    li.classList.toggle("checked", checkbox.checked);
  });
  
  return li;
}

// --- YouTube Recipe Video Helper ---
async function loadYoutubeVideos(recipeTitle, ingredients) {
  el.youtubeSection.style.display = "none";
  el.youtubeErrorMessage.style.display = "none";
  el.youtubeContentContainer.style.display = "none";

  const cacheKey = `${recipeTitle}:${normalizedIngredientKey(ingredients)}`;
  const cachedVideos = sessionCache.videos.get(cacheKey);
  if (cachedVideos) {
    currentVideos = cachedVideos;
    if (cachedVideos.length > 0) {
      el.youtubeSection.style.display = "block";
      el.youtubeContentContainer.style.display = "grid";
      selectPrimaryVideo(0);
    } else {
      showYoutubeFallback(recipeTitle);
    }
    return;
  }
  
  try {
    const response = await fetch(API_ENDPOINTS.searchYoutube, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: recipeTitle,
        ingredients: ingredients
      })
    });
    
    if (!response.ok) throw new Error("Failed to fetch YouTube videos");
    
    const data = await response.json();
    if (data.videos && data.videos.length > 0) {
      currentVideos = data.videos;
      sessionCache.videos.set(cacheKey, currentVideos);
      el.youtubeSection.style.display = "block";
      el.youtubeContentContainer.style.display = "grid";
      selectPrimaryVideo(0);
    } else {
      console.log("No YouTube videos returned or YouTube search is disabled/unconfigured.");
      sessionCache.videos.set(cacheKey, []);
      showYoutubeFallback(recipeTitle);
    }
  } catch (err) {
    console.error("Error loading YouTube helper:", err);
    sessionCache.videos.set(cacheKey, []);
    showYoutubeFallback(recipeTitle);
  }
}

function showYoutubeFallback(recipeTitle) {
  el.youtubeSection.style.display = "block";
  el.youtubeErrorMessage.style.display = "block";
  el.youtubeErrorMessage.innerHTML = "";

  const message = document.createElement("p");
  message.style.marginBottom = "8px";
  message.textContent = "The interactive video helper is unavailable until YOUTUBE_API_KEY is configured in Netlify.";

  const link = document.createElement("a");
  link.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(recipeTitle + " recipe")}`;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.className = "btn-secondary";
  link.style.cssText = "display: inline-flex; align-items: center; gap: 6px; text-decoration: none; font-size: 0.88rem; padding: 6px 12px; border-radius: 4px; color: var(--theme-primary); border: 1px solid var(--theme-primary);";
  link.textContent = `Search on YouTube for "${recipeTitle}"`;

  el.youtubeErrorMessage.appendChild(message);
  el.youtubeErrorMessage.appendChild(link);
  el.youtubeContentContainer.style.display = "none";
}

function selectPrimaryVideo(index) {
  if (index < 0 || index >= currentVideos.length) return;
  const video = currentVideos[index];
  
  // Hide player and reset source to stop any playing video
  el.youtubePrimaryPlayer.style.display = "none";
  el.youtubePrimaryPlayer.src = "";
  
  // Show facade and load thumbnail image
  el.youtubeFacade.style.display = "block";
  el.youtubeFacadeThumb.style.backgroundImage = `url('https://img.youtube.com/vi/${video.videoId}/hqdefault.jpg')`;
  
  // Set single-use click listener to load actual iframe on demand
  el.youtubeFacade.onclick = () => {
    el.youtubeFacade.style.display = "none";
    el.youtubePrimaryPlayer.style.display = "block";
    el.youtubePrimaryPlayer.src = `https://www.youtube.com/embed/${video.videoId}?autoplay=1`;
  };

  el.youtubePrimaryTitle.textContent = video.title;
  el.youtubePrimaryChannel.textContent = video.channelName;
  el.youtubePrimaryLink.href = `https://www.youtube.com/watch?v=${video.videoId}`;
  
  renderAlternatives(index);
}

function renderAlternatives(selectedIndex) {
  el.youtubeAlternativesContainer.innerHTML = "";
  let hasAlternatives = false;
  
  currentVideos.forEach((video, idx) => {
    if (idx === selectedIndex) return;
    hasAlternatives = true;
    
    const card = document.createElement("div");
    card.className = "alt-video-card";

    const thumb = document.createElement("div");
    thumb.className = "alt-video-thumb";
    thumb.style.backgroundImage = `url('https://img.youtube.com/vi/${video.videoId}/hqdefault.jpg')`;
    thumb.textContent = "▶";

    const info = document.createElement("div");
    info.className = "alt-video-info";

    const title = document.createElement("div");
    title.className = "alt-video-title";
    title.textContent = video.title;

    const channel = document.createElement("div");
    channel.className = "alt-video-channel";
    channel.textContent = video.channelName;

    info.appendChild(title);
    info.appendChild(channel);
    card.appendChild(thumb);
    card.appendChild(info);

    card.addEventListener("click", () => {
      selectPrimaryVideo(idx);
    });
    el.youtubeAlternativesContainer.appendChild(card);
  });
  
  el.youtubeAlternativesContainer.style.display = hasAlternatives ? "flex" : "none";
}

// --- Google Places Grocery Finder ---
function renderPlacesCards(places) {
  if (places && places.length > 0) {
    places.forEach(place => {
      const card = document.createElement("div");
      card.className = "place-card";

      const placeInfo = document.createElement("div");
      placeInfo.className = "place-info";

      const name = document.createElement("h5");
      name.textContent = place.name || "Nearby grocery store";

      const meta = document.createElement("div");
      meta.className = "place-meta";

      const rating = document.createElement("span");
      rating.className = "place-rating";
      rating.textContent = place.rating !== "N/A" ? `★ ${place.rating}` : "No rating";

      const status = document.createElement("span");
      const statusClass = place.status === "Open Now" ? "open" : (place.status === "Closed" ? "closed" : "");
      status.className = `place-status ${statusClass}`.trim();
      status.textContent = place.status || "Status Unknown";

      const directions = document.createElement("a");
      directions.href = place.directionsLink || "https://www.google.com/maps/search/grocery+stores";
      directions.target = "_blank";
      directions.rel = "noopener noreferrer";
      directions.className = "btn-place-dir";
      directions.textContent = "Directions";

      meta.appendChild(rating);
      meta.appendChild(status);
      placeInfo.appendChild(name);
      placeInfo.appendChild(meta);
      card.appendChild(placeInfo);
      card.appendChild(directions);
      el.placesListContainer.appendChild(card);
    });
    return;
  }

  const tipCard = document.createElement("div");
  tipCard.className = "place-card";
  tipCard.style.gridColumn = "1 / -1";
  tipCard.style.justifyContent = "center";
  tipCard.style.textAlign = "center";
  tipCard.style.padding = "15px";

  const tip = document.createElement("div");
  tip.style.color = "var(--theme-text-muted)";
  tip.style.fontSize = "0.9rem";
  tip.textContent = "Map loaded. Use the map above to view nearby grocery stores.";

  tipCard.appendChild(tip);
  el.placesListContainer.appendChild(tipCard);
}

function findNearbyStores() {
  el.placesStatus.style.display = "block";
  el.placesStatus.textContent = "📍 Requesting location access...";
  el.placesListContainer.style.display = "none";

  if (!navigator.geolocation) {
    el.placesStatus.textContent = "❌ Geolocation is not supported by your browser.";
    showPlacesFallback(null, null);
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;

      el.placesStatus.textContent = "📍 Loading map and searching nearby stores...";

      // Always render the map iframe first
      const mapIframeHtml = `
        <div class="map-embed-wrapper" style="width:100%; grid-column: 1 / -1; margin-bottom:15px; border-radius:12px; overflow:hidden; box-shadow:0 4px 15px rgba(0,0,0,0.06); border: 1px solid var(--theme-glass-border);">
          <iframe 
            src="https://maps.google.com/maps?q=grocery+stores+near+${lat},${lng}&t=&z=14&ie=UTF8&iwloc=&output=embed" 
            width="100%" 
            height="320" 
            frameborder="0" 
            style="border:0; display:block;" 
            allowfullscreen
          ></iframe>
        </div>
      `;

      try {
        const storeCacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
        const cachedStores = sessionCache.stores.get(storeCacheKey);
        if (cachedStores) {
          el.placesStatus.style.display = "none";
          el.placesListContainer.innerHTML = mapIframeHtml;
          renderPlacesCards(cachedStores);
          el.placesListContainer.style.display = "grid";
          return;
        }

        const response = await fetch(API_ENDPOINTS.nearbyStores, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ latitude: lat, longitude: lng })
        });

        if (!response.ok) throw new Error("Places request failed");

        const data = await response.json();
        sessionCache.stores.set(storeCacheKey, data.places || []);
        
        el.placesStatus.style.display = "none";
        el.placesListContainer.innerHTML = mapIframeHtml;
        renderPlacesCards(data.places || []);
        el.placesListContainer.style.display = "grid";

      } catch (err) {
        console.error("Error finding nearby stores:", err);
        el.placesStatus.style.display = "none";
        el.placesListContainer.innerHTML = mapIframeHtml;
        const errorCard = document.createElement("div");
        errorCard.className = "place-card";
        errorCard.style.gridColumn = "1 / -1";
        errorCard.style.justifyContent = "center";
        errorCard.style.textAlign = "center";
        errorCard.style.padding = "15px";
        errorCard.innerHTML = `
          <div style="color: var(--theme-text-muted); font-size: 0.9rem;">
            🗺️ Map loaded! Interactive search results are currently in demo mode.
          </div>
        `;
        el.placesListContainer.appendChild(errorCard);
        el.placesListContainer.style.display = "grid";
      }
    },
    (error) => {
      console.error("Geolocation error:", error);
      el.placesStatus.style.display = "none";
      showPlacesFallback(null, null);
    }
  );
}

function showPlacesFallback(lat, lng) {
  // If location fails or is denied, render a general map centered around grocery stores
  const q = (lat !== null && lng !== null) ? `grocery+stores+near+${lat},${lng}` : 'grocery+stores';
  const mapIframeHtml = `
    <div class="map-embed-wrapper" style="width:100%; grid-column: 1 / -1; margin-bottom:15px; border-radius:12px; overflow:hidden; box-shadow:0 4px 15px rgba(0,0,0,0.06); border: 1px solid var(--theme-glass-border);">
      <iframe 
        src="https://maps.google.com/maps?q=${q}&t=&z=14&ie=UTF8&iwloc=&output=embed" 
        width="100%" 
        height="320" 
        frameborder="0" 
        style="border:0; display:block;" 
        allowfullscreen
      ></iframe>
    </div>
  `;
  el.placesListContainer.innerHTML = mapIframeHtml;
  
  const descCard = document.createElement("div");
  descCard.className = "place-card";
  descCard.style.gridColumn = "1 / -1";
  descCard.style.justifyContent = "center";
  descCard.style.textAlign = "center";
  descCard.style.padding = "15px";
  descCard.innerHTML = `
    <div style="color: var(--theme-text-muted); font-size: 0.9rem;">
      📍 General grocery stores map shown. Enable location access for localized results!
    </div>
  `;
  el.placesListContainer.appendChild(descCard);
  el.placesListContainer.style.display = "grid";
}

// Reset state
function resetApp() {
  if (state.isRecording) {
    stopRecording();
  }
  state.ingredients = [];
  state.uncertainIngredients = [];
  state.recipeData = null;
  state.editingUncertainIndex = -1;
  currentVideos = [];
  
  el.ingredientsText.value = "";
  el.voiceTranscriptText.textContent = "";
  el.voiceTranscriptContainer.style.display = "none";
  el.voiceStatusText.textContent = "Tap the microphone to speak ingredients";
  
  clearImagePreview();
  showStep("extract");
}
