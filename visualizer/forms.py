from urllib.parse import urlparse

from django import forms


class MusicLinkForm(forms.Form):
    url = forms.URLField()

    def clean_url(self):
        url = self.cleaned_data['url'].strip()
        parsed = urlparse(url)
        if parsed.scheme not in {'http', 'https'} or not parsed.netloc:
            raise forms.ValidationError('Enter a valid http(s) URL.')
        return url
