(() => {
    const apikey = localStorage.getItem('apikey');
    if (!apikey) return;
  
    chrome.runtime.sendMessage({
      type: 'KB_APIKEY',
      apikey
    });
  })();
  