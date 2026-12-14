(() => {
  const ageGate = document.querySelector("#community-age-gate");
  const ageForm = document.querySelector("#community-age-form");
  const ageNotice = document.querySelector("#community-age-notice");
  const content = document.querySelector("#community-content");
  const notice = document.querySelector("#connect-community-notice");
  const feed = document.querySelector("#connect-community-feed");
  const refreshButton = document.querySelector("#connect-refresh-community");
  const state = { account: null, posts: [] };

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === "string") node.textContent = text;
    return node;
  }

  function showNotice(target, message, type = "") {
    target.textContent = message;
    target.className = `connect-notice${type ? ` is-${type}` : ""}`;
  }

  async function request(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !(options.body instanceof Blob)) {
      headers.set("Content-Type", "application/json");
      options.body = JSON.stringify(options.body);
    }
    const response = await fetch(url, {
      ...options,
      headers,
      credentials: "same-origin",
      cache: "no-store"
    });
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error(`The server returned an invalid response (${response.status}).`);
    }
    if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
    return result;
  }

  async function loadAccount() {
    try {
      const result = await request("/api/connect/auth/session");
      state.account = result.authenticated ? result : null;
    } catch (error) {
      state.account = null;
      showNotice(notice, `Could not check your sign-in status: ${error.message}`, "error");
    }
  }

  function renderComments(post, container) {
    container.replaceChildren();
    for (const comment of post.comments || []) {
      const row = element("article", "connect-comment");
      const heading = element("div", "connect-comment-heading");
      heading.append(element("strong", "", comment.author_alias));
      heading.append(element("time", "", new Date(comment.created_at).toLocaleString()));
      row.append(heading, element("p", "", comment.body));
      container.append(row);
    }
    if (!post.comments || !post.comments.length) {
      container.append(element("p", "connect-comment-empty", "No comments yet. Start the conversation."));
    }
  }

  function renderPost(post) {
    const card = element("article", "connect-post-card");
    const heading = element("div", "connect-post-heading");
    const author = element("div");
    author.append(element("p", "connect-kicker", "COMMUNITY TOPIC"));
    author.append(element("p", "connect-post-author", post.author_alias));
    heading.append(author, element("time", "", new Date(post.created_at).toLocaleString()));
    card.append(heading, element("h3", "", post.topic), element("p", "connect-post-body", post.body));

    const comments = element("div", "connect-comments");
    renderComments(post, comments);
    card.append(comments);
    if (state.account && state.account.email_confirmed && state.account.member.status === "approved") {
      const form = element("form", "connect-comment-form");
      const input = document.createElement("textarea");
      input.name = "body";
      input.rows = 2;
      input.maxLength = 2500;
      input.required = true;
      input.placeholder = "Add a respectful comment";
      const submit = element("button", "button button-gold", "Comment");
      submit.type = "submit";
      form.append(input, submit);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        submit.disabled = true;
        try {
          const result = await request(`/api/connect/posts/${encodeURIComponent(post.id)}/comments`, {
            method: "POST",
            body: { body: input.value.trim() }
          });
          post.comments = Array.isArray(post.comments) ? post.comments : [];
          post.comments.push(result.comment);
          renderComments(post, comments);
          input.value = "";
        } catch (error) {
          showNotice(notice, `Could not post your comment: ${error.message}`, "error");
        } finally {
          submit.disabled = false;
        }
      });
      card.append(form);
    } else if (!state.account) {
      const signIn = element("a", "connect-signup-prompt", "Sign in or register to comment");
      signIn.href = "ladies-connect.html?auth=login";
      card.append(signIn);
    } else {
      card.append(element("p", "connect-private-note", "Confirm your email before commenting."));
    }
    return card;
  }

  async function loadPosts() {
    feed.replaceChildren(element("p", "connect-empty", "Loading community topics…"));
    refreshButton.disabled = true;
    try {
      const result = await request("/api/connect/posts");
      state.posts = Array.isArray(result.posts) ? result.posts : [];
      feed.replaceChildren();
      if (!state.posts.length) {
        feed.append(element("p", "connect-empty", "There are no community topics yet."));
        return;
      }
      for (const post of state.posts) feed.append(renderPost(post));
    } catch (error) {
      showNotice(notice, `Could not load community topics: ${error.message}`, "error");
    } finally {
      refreshButton.disabled = false;
    }
  }

  async function showCommunity() {
    ageGate.hidden = true;
    content.hidden = false;
    await loadAccount();
    await loadPosts();
  }

  ageForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ageForm.elements.confirm.checked) {
      showNotice(ageNotice, "Confirm that you are at least 18 years old to continue.", "error");
      return;
    }
    const submit = ageForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    showNotice(ageNotice, "Confirming age…");
    try {
      await request("/api/connect/age-gate/confirm", {
        method: "POST",
        body: { confirm: true }
      });
      showNotice(ageNotice, "");
      await showCommunity();
    } catch (error) {
      showNotice(ageNotice, `Could not continue: ${error.message}`, "error");
    } finally {
      submit.disabled = false;
    }
  });

  refreshButton.addEventListener("click", () => loadPosts());
  request("/api/connect/age-gate/status")
    .then((result) => {
      if (result.confirmed) return showCommunity();
      ageGate.hidden = false;
      content.hidden = true;
      return undefined;
    })
    .catch((error) => showNotice(ageNotice, `Community is unavailable: ${error.message}`, "error"));
})();
