function initGalleryPage() {
  const grid = document.getElementById("galleryGrid");
  if (!grid) return; 

  const photos = [
    "gallery/event.jpg",
    "gallery/gp_pic.jpg",
    "gallery/overview.jpg",
    "gallery/random_pic.jpg",
    "gallery/vision.jpg",
    "gallery/winner.jpg",
  ];
  grid.innerHTML = photos
    .map(
      (p) => `
      <div class="gallery-photo">
        <img src="../image/${p}" alt="McHack event photo" onerror="this.parentElement.classList.add('gallery-photo-empty'); this.remove();" />
      </div>
    `,
    )
    .join("");

  const hint = document.getElementById("galleryLoginHint");
  if (!hint) return;
  const user = AUTH.getCurrentUser();
  if (!user) {
    hint.innerHTML = `<a href="login.html" style="color: var(--accent); font-weight: 600">log in first</a>`;
  } else {
    hint.textContent = "browse the hackathons list";
    hint.style.fontWeight = "600";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initGalleryPage();
});
