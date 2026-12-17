import "@shopify/ui-extensions/preact";
import {render} from 'preact';
import {useEffect, useState} from 'preact/hooks';
import {listenForPass} from './scan.mjs';

export default async () => {
  render(<Extension />, document.body);
};

function Extension() {
  const {i18n, scanner} = shopify;
  const [status, setStatus] = useState('ready');
  const canScan = ['ready', 'unknown', 'camera_error'].includes(status);
  const adding = status === 'adding';
  const success = status === 'added' || status === 'already';
  useEffect(() => {
    const stop = listenForPass(shopify, setStatus, () => {
      setStatus('added');
      shopify.toast.show(i18n.translate('added'));
      window.close();
    });
    return () => {
      stop();
      scanner?.hideCameraScanner?.();
    };
  }, []);

  function camera() {
    try {
      scanner.showCameraScanner();
    } catch {
      setStatus('camera_error');
    }
  }

  return (
    <s-page heading={i18n.translate('name')}>
      <s-scroll-box>
        <s-stack direction="block" padding="base" gap="base">
          <s-banner heading={i18n.translate(status)}
            tone={success ? 'success' : adding || status === 'ready' ? 'info' : 'critical'} />
          {canScan && <>
            <s-text>{i18n.translate('instructions')}</s-text>
            <s-button variant="primary" onClick={camera}>{i18n.translate('camera')}</s-button>
          </>}
          {!adding && <s-button onClick={() => window.close()}>{i18n.translate('back')}</s-button>}
        </s-stack>
      </s-scroll-box>
    </s-page>
  );
}
