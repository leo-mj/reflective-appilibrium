PID_FILE := backend/.server.pid

# Branding assets are generated, not hand-drawn: the sources are the HTML files
# in app/branding/, rendered with whatever Chrome is installed. Re-run after
# editing either of them. Nothing in CI depends on this — the PNGs are checked
# in, since the deploy has no browser to render them with.
CHROME := /Applications/Google Chrome.app/Contents/MacOS/Google Chrome
SHOT := --headless --disable-gpu --hide-scrollbars
BRANDING := file://$(CURDIR)/app/branding

.PHONY: start stop measure-startup og-image icons branding

branding: og-image icons

og-image:
	"$(CHROME)" $(SHOT) --window-size=1200,630 \
		--screenshot=app/public/og-image.png app/branding/og-card.html

# Rendered at 512 and downscaled: Chrome will not lay out a window much under
# 500px, so shooting these at their final size crops a larger viewport.
icons:
	"$(CHROME)" $(SHOT) --default-background-color=00000000 \
		--window-size=512,512 --screenshot=/tmp/re-icon-full.png \
		"$(BRANDING)/icon.html?v=full"
	"$(CHROME)" $(SHOT) --default-background-color=00000000 \
		--window-size=512,512 --screenshot=/tmp/re-icon-small.png \
		"$(BRANDING)/icon.html?v=small"
	sips -z 180 180 /tmp/re-icon-full.png --out app/public/apple-touch-icon.png
	sips -z 32 32 /tmp/re-icon-small.png --out app/public/favicon.png

# The venv is excluded from --reload, whose own exclusions match file names
# only: a fresh install, or macOS touching every file in it, restarts the server
# in a loop. The path has to be absolute, as the paths it is compared with are.
start:
	uvicorn backend.main:app --reload --reload-exclude "$(CURDIR)/backend/.venv" & echo $$! > $(PID_FILE)

stop:
	@if [ -f $(PID_FILE) ]; then \
		kill $$(cat $(PID_FILE)) && rm $(PID_FILE); \
	else \
		echo "No PID file found — is the server running?"; \
	fi

# How long the backend takes to start and what it loads to get there: the bytes
# `import backend.main` reads, the server's time to answer /api/health, and the
# first score and simulation. ARGS=--cold drops the packages from the file
# cache first (Linux; on macOS run `sudo purge` before). See the module's
# docstring for which numbers to trust.
measure-startup:
	python -m backend.tools.measure_startup $(ARGS)
