import UIKit

// A photo from a note on the whole screen: it grows from where it sits in the page, pinches and
// double-taps to zoom, and goes back when it is dragged up or down (PhoneCards' `photo`).
final class PhotoViewer: UIViewController, UIScrollViewDelegate, UIGestureRecognizerDelegate {
    private let image: UIImage
    /// Where it sits in the page, in the window's points.
    private let source: CGRect
    private let label: String
    var onShare: () -> Void = {}
    var onClosed: () -> Void = {}

    private let backdrop = UIView()
    private let scroll = UIScrollView()
    private let picture = UIImageView()
    private var buttons: [UIButton] = []
    private var laidOut = CGSize.zero
    private var arrived = false

    init(image: UIImage, source: CGRect, label: String) {
        self.image = image
        self.source = source
        self.label = label
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .overFullScreen
        modalPresentationCapturesStatusBarAppearance = true
        overrideUserInterfaceStyle = .dark
    }
    required init?(coder: NSCoder) { nil }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        backdrop.backgroundColor = .black
        backdrop.alpha = 0
        scroll.delegate = self
        scroll.maximumZoomScale = 5
        scroll.showsVerticalScrollIndicator = false
        scroll.showsHorizontalScrollIndicator = false
        scroll.contentInsetAdjustmentBehavior = .never
        picture.image = image
        picture.contentMode = .scaleAspectFill
        picture.clipsToBounds = true
        picture.isAccessibilityElement = true
        picture.accessibilityTraits = .image
        picture.accessibilityLabel = label.isEmpty ? "Image" : label
        scroll.addSubview(picture)
        for part in [backdrop, scroll] {
            part.frame = view.bounds
            part.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.addSubview(part)
        }
        addButton("xmark", "Close", leading: true) { [weak self] in self?.close() }
        addButton("square.and.arrow.up", "Share", leading: false) { [weak self] in self?.onShare() }

        let double = UITapGestureRecognizer(target: self, action: #selector(zoom(_:)))
        double.numberOfTapsRequired = 2
        let single = UITapGestureRecognizer(target: self, action: #selector(toggleButtons))
        single.require(toFail: double)
        let drag = UIPanGestureRecognizer(target: self, action: #selector(dragged(_:)))
        drag.delegate = self
        [double, single, drag].forEach(view.addGestureRecognizer)
    }

    private func addButton(_ symbol: String, _ name: String, leading: Bool, run: @escaping () -> Void) {
        var look: UIButton.Configuration
        if #available(iOS 26.0, *) { look = .glass() } else {
            look = .gray()
            look.background.visualEffect = UIBlurEffect(style: .systemThinMaterialDark)
        }
        look.image = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 16, weight: .medium))
        look.cornerStyle = .capsule
        let button = UIButton(configuration: look, primaryAction: UIAction { _ in run() })
        button.tintColor = .white
        button.accessibilityLabel = name
        button.alpha = 0
        button.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(button)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            button.widthAnchor.constraint(equalToConstant: 44),
            button.heightAnchor.constraint(equalToConstant: 44),
            button.topAnchor.constraint(equalTo: safe.topAnchor, constant: 8),
            leading ? button.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 16) : button.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -16),
        ])
        buttons.append(button)
    }

    /// The picture as large as it fits.
    private var fitted: CGRect {
        let room = view.bounds.size
        guard image.size.width > 0, image.size.height > 0 else { return view.bounds }
        let scale = min(room.width / image.size.width, room.height / image.size.height)
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        return CGRect(x: (room.width - size.width) / 2, y: (room.height - size.height) / 2, width: size.width, height: size.height)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard view.bounds.size != laidOut else { return }
        laidOut = view.bounds.size
        guard arrived else { return }
        scroll.zoomScale = 1
        picture.frame = fitted
        scroll.contentSize = view.bounds.size
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !arrived else { return }
        arrived = true
        scroll.contentSize = view.bounds.size
        let calm = UIAccessibility.isReduceMotionEnabled
        picture.frame = calm || source.isEmpty ? fitted : source
        picture.layer.cornerRadius = calm ? 0 : 6
        picture.alpha = calm ? 0 : 1
        UIView.animate(withDuration: 0.38, delay: 0, usingSpringWithDamping: 0.86, initialSpringVelocity: 0) {
            self.picture.frame = self.fitted
            self.picture.layer.cornerRadius = 0
            self.picture.alpha = 1
            self.backdrop.alpha = 1
            self.buttons.forEach { $0.alpha = 1 }
        }
    }

    private func close() {
        view.isUserInteractionEnabled = false
        let calm = UIAccessibility.isReduceMotionEnabled || source.isEmpty
        // Out of the zoomed scroll view, where it is on the screen now.
        let now = view.convert(picture.bounds, from: picture)
        scroll.zoomScale = 1
        picture.transform = .identity
        view.addSubview(picture)
        picture.frame = now
        UIView.animate(withDuration: 0.28, delay: 0, options: .curveEaseOut) {
            if calm { self.picture.alpha = 0 } else {
                self.picture.frame = self.source
                self.picture.layer.cornerRadius = 6
            }
            self.backdrop.alpha = 0
            self.buttons.forEach { $0.alpha = 0 }
        } completion: { _ in
            self.dismiss(animated: false) { self.onClosed() }
        }
    }

    override func accessibilityPerformEscape() -> Bool {
        close()
        return true
    }

    func viewForZooming(in scrollView: UIScrollView) -> UIView? { picture }

    func scrollViewDidZoom(_ scrollView: UIScrollView) {
        // Smaller than the screen on a side, it stays in the middle of it.
        let room = scroll.bounds.size
        picture.center = CGPoint(x: max(picture.frame.width, room.width) / 2, y: max(picture.frame.height, room.height) / 2)
        scroll.contentSize = CGSize(width: max(picture.frame.width, room.width), height: max(picture.frame.height, room.height))
    }

    @objc private func zoom(_ tap: UITapGestureRecognizer) {
        if scroll.zoomScale > 1.01 { return scroll.setZoomScale(1, animated: true) }
        let at = tap.location(in: picture)
        let size = CGSize(width: scroll.bounds.width / 2.5, height: scroll.bounds.height / 2.5)
        scroll.zoom(to: CGRect(x: at.x - size.width / 2, y: at.y - size.height / 2, width: size.width, height: size.height), animated: true)
    }

    @objc private func toggleButtons() {
        let on = (buttons.first?.alpha ?? 0) < 0.5
        UIView.animate(withDuration: 0.2) { self.buttons.forEach { $0.alpha = on ? 1 : 0 } }
    }

    func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool {
        guard let drag = gesture as? UIPanGestureRecognizer else { return true }
        let going = drag.velocity(in: view)
        return scroll.zoomScale <= 1.01 && abs(going.y) > abs(going.x)
    }

    @objc private func dragged(_ drag: UIPanGestureRecognizer) {
        let by = drag.translation(in: view)
        let far = min(1, abs(by.y) / 300)
        switch drag.state {
        case .changed:
            let scale = 1 - far * 0.25
            picture.transform = CGAffineTransform(translationX: by.x, y: by.y).scaledBy(x: scale, y: scale)
            backdrop.alpha = 1 - far * 0.8
            buttons.forEach { $0.alpha = 1 - far * 2 }
        case .ended, .cancelled:
            if drag.state == .ended, abs(by.y) > 90 || abs(drag.velocity(in: view).y) > 700 { return close() }
            UIView.animate(withDuration: 0.3, delay: 0, usingSpringWithDamping: 0.85, initialSpringVelocity: 0) {
                self.picture.transform = .identity
                self.backdrop.alpha = 1
                self.buttons.forEach { $0.alpha = 1 }
            }
        default: break
        }
    }
}
